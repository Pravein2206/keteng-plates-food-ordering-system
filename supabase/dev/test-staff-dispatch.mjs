import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { db, request, setupDatabase, sql, submit } from "./postgres-test.mjs";

const staff = randomUUID();
const riderA = randomUUID();
const riderB = randomUUID();
const banned = randomUUID();
const date = "2026-12-29";
const address = "Unit 2, Block A\nLeave at desk";
const legacy = request();
let legacyRef;

async function run(query, params = [], id = staff, role = "staff", exp = Math.floor(Date.now() / 1000) + 3600) {
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: id, app_metadata: { role }, exp }),
    ]);
    const { rows } = await client.query(query, params);
    await client.query("commit");
    return rows[0]?.result;
  } finally {
    await client.query("rollback");
    client.release();
  }
}

const loadDay = (day = date) => run("select get_staff_dispatch($1) as result", [day]);
const rider = (id, ref, next = null) =>
  run("select rider_delivery($1,$2,true) as result", [ref, next], id, "rider");
const assign = (orders, id, single = false) => run(
  "select assign_dispatch_rider($1,$2,$3,$4,$5,$6) as result",
  [date, orders[0].batchId, orders[0].address.trim(), id,
    JSON.stringify(orders.map(({ id, riderId, status }) => ({ id, riderId, status }))),
    single ? orders[0].id : null],
);

async function verifiedOrder(location, batch = "lunch-1", created = "2026-12-28T16:00:00Z") {
  const customer = request();
  const { order_reference: ref } = await submit(customer);
  await db.query("update orders set delivery_address=$1, delivery_batch_id=$2, created_at=$3 where reference=$4",
    [location, batch, created, ref]);
  const grant = await run("select create_customer_receipt_upload_grant($1,$2,'png') as result", [ref, customer.token]);
  const path = ref + "/" + grant + "/receipt.png";
  await db.query("insert into storage.objects values ('payment-receipts',$1)", [path]);
  await run("select attach_customer_payment_receipt($1,$2,'BANK1234',$3,$4) as result", [ref, path, customer.token, grant]);
  await run("select review_payment(id,'verify') as result from orders where reference=$1", [ref]);
  return { ref, token: customer.token };
}

before(async () => {
  await setupDatabase();
  legacyRef = (await submit(legacy)).order_reference;
  for (const file of ["0012_sequential_order_references.sql", "0013_simplified_delivery_tracking.sql",
    "0014_rider_deliveries.sql", "0015_staff_dispatch.sql"]) await db.query(sql(file));
  await db.query(`insert into auth.users(id,email,raw_app_meta_data,banned_until) values
    ($1,'a@example.org','{"role":"rider"}',null), ($2,'b@example.org','{"role":"rider"}',null),
    ($3,'staff@example.org','{"role":"staff"}',null), ($4,'banned@example.org','{"role":"rider"}',now()+interval '1 day')`,
    [riderA, riderB, staff, banned]);
  await db.query(`update orders set payment_status='verified',receipt_path='old.png',delivery_address=$1,
    delivery_batch_label='Historic lunch',created_at='2026-12-28T16:00:00Z' where reference=$2`, [address, legacyRef]);
});

test("denies dispatch reads and writes to guests, riders, expired sessions and non-staff", async () => {
  for (const statement of ["select get_staff_dispatch('2026-12-29')",
    "select assign_dispatch_rider('2026-12-29','lunch-1','test',null,'[]')"]) {
    await assert.rejects(db.query("set role anon; " + statement), { code: "42501" });
    await assert.rejects(run(statement, [], riderA, "rider"), { code: "42501" });
    await assert.rejects(run(statement, [], staff, "staff", 1), { code: "42501" });
    await assert.rejects(run(statement, [], null), { code: "42501" });
  }
  await assert.rejects(run("select * from dispatch_candidates", [], riderA, "rider"), { code: "42501" });
});

test("dispatches a complete stop and hands off one order through delivery and customer tracking", async () => {
  const order = await verifiedOrder("  " + address + "  ");
  assert.equal(order.ref, "0001");
  const unit = await verifiedOrder("Unit 3, Block A");
  const batch = await verifiedOrder(address, "dinner-1");
  const tomorrow = await verifiedOrder(address, "lunch-1", "2026-12-29T16:00:00Z");
  const unpaid = await submit(request());
  await db.query("update orders set created_at='2026-12-28T16:00:00Z' where reference=$1", [unpaid.order_reference]);
  const day = await loadDay();
  assert.deepEqual(day.riders.map(r => r.id), [riderA, riderB]);
  assert.deepEqual(day.orders.map(o => o.reference).sort(), [legacyRef, order.ref, unit.ref, batch.ref].sort());
  assert.deepEqual((await loadDay("2026-12-30")).orders.map(o => o.reference), [tomorrow.ref]);
  const stop = day.orders.filter(o => o.batchId === "lunch-1" && o.address.trim() === address);
  assert.equal(stop[0].batchLabel, "Historic lunch");
  assert.equal(stop[1].address, "  " + address + "  ");
  assert.equal(await assign(stop, riderA), "assigned");
  const refreshed = (await loadDay()).orders;
  assert.deepEqual(refreshed, day.orders.map(o => stop.includes(o) ? { ...o, riderId: riderA } : o));
  assert.equal((await rider(riderA, legacyRef)).result, "found");
  assert.equal((await rider(riderA, order.ref)).result, "found");
  const single = [refreshed.find(o => o.reference === order.ref)];
  assert.equal(await assign(single, riderB, true), "assigned");
  assert.equal(await assign(single, riderA, true), "conflict");
  assert.equal((await rider(riderA, order.ref)).result, "missing");
  assert.equal((await rider(riderA, order.ref, "delivering")).result, "missing");
  assert.equal((await rider(riderB, legacyRef)).result, "missing");
  assert.equal((await rider(riderB, order.ref)).result, "found");
  for (const status of ["delivering", "delivered"]) {
    assert.equal((await rider(riderB, order.ref, status)).fulfillmentStatus, status);
    const tracking = await db.query("select * from get_customer_order_tracking($1,$2)", [order.ref, order.token]);
    assert.equal(tracking.rows[0].fulfillment_status, status);
    assert.equal(tracking.rows[0].payment_status, "verified");
    const current = (await loadDay()).orders.find(o => o.reference === order.ref);
    if (status === "delivering") assert.equal(current.status, status);
    else assert.equal(current, undefined);
  }
  assert.equal(await assign(single, riderA, true), "conflict");
  assert.equal((await rider(riderB, order.ref)).fulfillmentStatus, "delivered");
});

test("rejects invalid riders, changed membership and concurrent staff edits atomically", async () => {
  const one = await verifiedOrder("Unit 9");
  const two = await verifiedOrder("Unit 9");
  const group = async () => (await loadDay()).orders.filter(o => o.address === "Unit 9");
  const snapshot = await group();
  for (const id of [staff, banned, randomUUID()]) assert.equal(await assign(snapshot, id), "invalid_rider");
  assert.equal(await assign([snapshot[0]], riderA), "conflict");
  await verifiedOrder("Unit 9");
  assert.equal(await assign(snapshot, riderA), "conflict");
  const current = await group();
  assert.ok(current.every(o => !o.riderId));
  const results = await Promise.all([assign(current, riderA), assign(current, riderB)]);
  assert.deepEqual(results.sort(), ["assigned", "conflict"]);
  const updated = await group();
  assert.equal(new Set(updated.map(o => o.riderId)).size, 1);
  assert.equal(await assign([updated[0]], riderA === updated[0].riderId ? riderB : riderA, true), "assigned");
  assert.equal(await assign(updated, riderA), "conflict");
  assert.equal((await group()).find(o => o.reference === two.ref).riderId, updated[1].riderId);
  assert.equal(updated[0].reference, one.ref);
});
