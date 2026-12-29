// Run with Node 24 against the disposable loopback PostgreSQL cluster.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { db, request, setupDatabase, sql, submit } from "./postgres-test.mjs";

const rider = randomUUID();
const other = randomUUID();
const staff = randomUUID();
const missing = { result: "missing" };

async function asUser(id, role, work, exp = Math.floor(Date.now() / 1000) + 3600) {
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: id, app_metadata: { role }, exp }),
    ]);
    const result = await work(client);
    await client.query("commit");
    return result;
  } finally {
    await client.query("rollback");
    client.release();
  }
}

async function delivery(reference, next = null, confirmed = false, id = rider) {
  const { rows } = await asUser(id, "rider", (client) =>
    client.query("select rider_delivery($1,$2,$3) as result", [reference, next, confirmed]),
  );
  return rows[0].result;
}

async function createOrder(verified = true, assigned = rider) {
  const customer = request();
  const { order_reference: reference } = await submit(customer);
  if (verified) {
    await db.query("update orders set receipt_path = 'private.png', payment_status = 'pending_review' where reference = $1", [reference]);
    await asUser(staff, "staff", (client) =>
      client.query("select review_payment(id,'verify') from orders where reference = $1", [reference]),
    );
  }
  // US08 will populate this column. Fixtures set it as the database owner.
  await db.query("update orders set rider_id = $1 where reference = $2", [assigned, reference]);
  return { reference, token: customer.token };
}

const legacy = request();
let legacyRef;
before(async () => {
  await setupDatabase();
  legacyRef = (await submit(legacy)).order_reference;
  await db.query(sql("0012_sequential_order_references.sql"));
  await db.query(sql("0013_simplified_delivery_tracking.sql"));
  await db.query(sql("0014_rider_deliveries.sql"));
  await db.query("insert into auth.users(id) values ($1),($2),($3)", [rider, other, staff]);
  await db.query("insert into storage.objects values ('payment-receipts','private.png')");
  await db.query("update orders set payment_status = 'verified', receipt_path = 'private.png', rider_id = $1 where reference = $2", [rider, legacyRef]);
});

test("gates both operations on trusted, unexpired rider claims and denies staff capabilities", async () => {
  for (const action of [null, "delivering"]) {
    const call = (client) => client.query("select rider_delivery($1,$2)", [legacyRef, action]);
    await assert.rejects(asUser(staff, "staff", call), { code: "42501" });
    await assert.rejects(asUser(rider, "customer", call), { code: "42501" });
    await assert.rejects(asUser(null, "rider", call), { code: "42501" });
    await assert.rejects(asUser(rider, "rider", call, 1), { code: "42501" });
    await assert.rejects(db.query("set role anon; select rider_delivery('0001')"), { code: "42501" });
  }
  await asUser(rider, "rider", async (client) => {
    assert.equal((await client.query("select * from orders")).rowCount, 0);
    assert.equal((await client.query("select * from storage.objects")).rowCount, 0);
  });
  const denied = [
    "select review_payment(1,'verify')",
    "select advance_order_fulfillment(1,'delivering')",
    "select * from rider_delivery_events",
    "select * from rider_search_limits",
    "update orders set rider_id = null",
    "update menu_items set price_sen = 1",
  ];
  if ((await db.query("select to_regprocedure('public.set_menu_item_price(bigint,integer,integer)') as fn")).rows[0].fn) {
    denied.push("select set_menu_item_price(1,1500,2000)", "select set_menu_item_availability(1,true,false)");
  }
  for (const statement of denied) {
    await assert.rejects(asUser(rider, "rider", (client) => client.query(statement)), { code: "42501" });
  }
});

test("returns only the assigned verified order and makes all misses indistinguishable", async () => {
  const { reference } = await createOrder();
  assert.equal(reference, "0001");
  for (const ref of [reference, legacyRef]) {
    assert.deepEqual(await delivery(ref), {
      result: "found", reference: ref, address: "Test Street", batch: "Lunch 1", fulfillmentStatus: "not_started",
    });
  }
  const unpaid = await createOrder(false);
  const unassigned = await createOrder(true, null);
  const someoneElse = await createOrder(true, other);
  for (const ref of ["1", "000", "000%", "KP-", "9999", unpaid.reference, unassigned.reference, someoneElse.reference]) {
    assert.deepEqual(await delivery(ref), missing);
  }
  assert.deepEqual(await delivery(unpaid.reference, "delivering"), missing);
  assert.deepEqual(await delivery(someoneElse.reference, "delivering"), missing);
  assert.deepEqual(await delivery(reference, null, false, other), missing);
  assert.equal((await delivery(legacyRef, "delivering")).fulfillmentStatus, "delivering");
  await db.query("delete from rider_search_limits");
});

test("rechecks assignment and verified payment on updates after a lookup", async () => {
  const { reference } = await createOrder();
  assert.equal((await delivery(reference)).result, "found");
  await db.query("update orders set rider_id = $1 where reference = $2", [other, reference]);
  assert.deepEqual(await delivery(reference, "delivering"), missing);
  assert.deepEqual(await delivery(reference), missing);
  assert.equal((await delivery(reference, null, false, other)).result, "found");
  await asUser(staff, "staff", (client) =>
    client.query("select review_payment(id,'undo') from orders where reference = $1", [reference]),
  );
  assert.deepEqual(await delivery(reference, "delivering", false, other), missing);
});

test("requires confirmation and records both transitions for staff and token-protected tracking", async () => {
  const { reference, token } = await createOrder();
  const conflict = { result: "conflict" };
  assert.deepEqual(await delivery(reference, "delivered", true), conflict);
  assert.deepEqual(await delivery(reference, "preparing"), { result: "invalid" });
  for (const next of ["delivering", "delivered"]) {
    if (next === "delivered") {
      assert.deepEqual(await delivery(reference, next), { result: "invalid" });
    }
    const result = await delivery(reference, next, next === "delivered");
    assert.equal(result.fulfillmentStatus, next);
    assert.deepEqual(await delivery(reference, next, true), conflict);
    const staffResult = await asUser(staff, "staff", (client) =>
      client.query("select fulfillment_status, fulfillment_updated_by, fulfillment_updated_at from orders where reference = $1", [reference]),
    );
    const row = staffResult.rows[0];
    assert.equal(row.fulfillment_status, next);
    assert.equal(row.fulfillment_updated_by, rider);
    assert.ok(row.fulfillment_updated_at instanceof Date);
    const tracking = await db.query("select * from get_customer_order_tracking($1,$2)", [reference, token]);
    assert.equal(tracking.rows[0].fulfillment_status, next);
    assert.equal((await db.query("select * from get_customer_order_tracking($1,$2)", [reference, legacy.token])).rowCount, 0);
  }
  assert.deepEqual(await delivery(reference, "delivering"), conflict);
  const events = await db.query(`select e.status, e.rider_id, e.occurred_at from rider_delivery_events e
    join orders o on o.id = e.order_id where o.reference = $1 order by e.occurred_at`, [reference]);
  assert.deepEqual(events.rows.map((event) => event.status), ["delivering", "delivered"]);
  assert.ok(events.rows.every((event) => event.rider_id === rider && event.occurred_at instanceof Date));
  await db.query("delete from rider_search_limits");
});

test("simultaneous actions commit one event per stage and cannot overwrite completion", async () => {
  const { reference } = await createOrder();
  for (const next of ["delivering", "delivered"]) {
    const responses = await Promise.all(Array.from({ length: 6 }, () => delivery(reference, next, true)));
    assert.equal(responses.filter((r) => r.fulfillmentStatus === next).length, 1);
    assert.equal(responses.filter((r) => r.result === "conflict").length, 5);
  }
  const events = await db.query(`select e.status from rider_delivery_events e
    join orders o on o.id = e.order_id where o.reference = $1 order by e.occurred_at`, [reference]);
  assert.deepEqual(events.rows.map((event) => event.status), ["delivering", "delivered"]);
});

test("limits probing across concurrent sessions, isolates accounts and resets after a minute", async () => {
  await db.query("delete from rider_search_limits");
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => delivery(String(9000 + i))));
  assert.equal(results.filter((r) => r.result === "missing").length, 15);
  assert.equal(results.filter((r) => r.result === "limited").length, 5);
  assert.deepEqual(await delivery(legacyRef, "delivered", true), { result: "limited" });
  assert.deepEqual(await delivery(legacyRef, null, false, other), missing);
  await db.query("update rider_search_limits set window_start = now() - interval '61 seconds' where rider_id = $1", [rider]);
  assert.equal((await delivery(legacyRef)).fulfillmentStatus, "delivering");
});
