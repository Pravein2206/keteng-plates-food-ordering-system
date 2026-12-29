// Exercises the full migration sequence in a disposable database, including the real menu seed.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { db, request, setupDatabase, sql } from "./postgres-test.mjs";

const staff = randomUUID();
const rider = randomUUID();
let itemId;
const first = request();
const second = request();

async function asRole(role, query, params = []) {
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query(role === "anon" ? "set local role anon" : "set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: role === "staff" ? staff : rider, app_metadata: { role }, exp: Math.floor(Date.now() / 1000) + 3600 }),
    ]);
    const { rows } = await client.query(query, params);
    await client.query("commit");
    return rows[0];
  } finally {
    await client.query("rollback");
    client.release();
  }
}

function checkout(customer, total) {
  return asRole("anon", "select * from submit_order_with_expected_total($1,$2,$3,$4,$5)", [
    customer.key, JSON.stringify([{ item_id: itemId, quantity: 1 }]),
    { fullName: "Test", phoneNumber: "+60123456789", address: "Unit 1", deliveryBatchId: "lunch-1" },
    customer.token, total,
  ]);
}

async function summary(reference, token) {
  return (await asRole("anon", "select get_customer_order_summary($1,$2) as result", [reference, token])).result;
}

before(async () => {
  await setupDatabase({ useSeed: true });
  itemId = Number((await db.query("select id from menu_items where code = 'M1'")).rows[0].id);
  for (const file of ["0012_sequential_order_references.sql", "0013_simplified_delivery_tracking.sql",
    "0014_rider_deliveries.sql", "0015_staff_dispatch.sql"]) await db.query(sql(file));
  await db.query("insert into auth.users(id, email, raw_app_meta_data) values ($1,'rider@example.org','{\"role\":\"rider\"}')", [rider]);
});

test("price changes and sold-out items roll back checkout and allocation; retry keeps the original order", async () => {
  await assert.rejects(asRole("rider", "select set_menu_item_price($1,1500,1800)", [itemId]), { code: "42501" });
  await asRole("staff", "select set_menu_item_price($1,1500,1800)", [itemId]);
  await assert.rejects(checkout(first, 1700), /Order total changed/);
  assert.equal((await db.query("select last_number from order_reference_counter")).rows[0].last_number, "0");
  assert.equal((await db.query("select count(*) from order_customer_access")).rows[0].count, "0");
  const placed = await checkout(first, 2000);
  assert.deepEqual(placed, { outcome: "created", order_reference: "0001", total_sen: "2000" });
  await asRole("staff", "select set_menu_item_price($1,1800,2000)", [itemId]);
  await asRole("staff", "select set_menu_item_availability($1,true,false)", [itemId]);
  await assert.rejects(checkout(second, 2200), /missing or unavailable/);
  assert.deepEqual(await checkout(first, 2200), { ...placed, outcome: "duplicate" });
  await asRole("staff", "select set_menu_item_availability($1,false,true)", [itemId]);
  assert.equal((await checkout(second, 2200)).order_reference, "0002");
  const saved = await summary("0001", first.token);
  assert.equal(saved.total_sen, 2000);
  assert.equal(saved.order_items[0].unit_price_sen, 1800);
  assert.equal(saved.payment_reference, null);
  assert.equal(await summary("0001", second.token), null);
  assert.equal(await summary("0002", first.token), null);
});

test("verified sales and customer PDF data remain consistent across dispatch and delivery", async () => {
  const grant = await asRole("anon", "select create_customer_receipt_upload_grant('0001',$1,'png') as id", [first.token]);
  const path = "0001/" + grant.id + "/receipt.png";
  await db.query("insert into storage.objects values ('payment-receipts',$1)", [path]);
  await asRole("anon", "select attach_customer_payment_receipt('0001',$1,'BANK1234',$2,$3)", [path, first.token, grant.id]);
  const { id } = (await db.query("select id from orders where reference='0001'")).rows[0];
  await asRole("staff", "select review_payment($1,'verify')", [id]);
  await db.query("update orders set created_at='2026-12-28T16:00:00Z' where reference in ('0001','0002')");
  const saved = await summary("0001", first.token);
  assert.equal(saved.payment_reference, "BANK1234");
  assert.equal(saved.reference, "0001");
  assert.doesNotMatch(JSON.stringify(saved), /receipt_path|receipt.png|token|rejection_note/);
  const dispatch = await asRole("staff", "select get_staff_dispatch('2026-12-29') as data");
  assert.deepEqual(dispatch.data.orders.map(order => order.reference), ["0001"]);
  const { batchId, address, status, riderId } = dispatch.data.orders[0];
  await asRole("staff", "select assign_dispatch_rider('2026-12-29',$1,$2,$3,$4)", [
    batchId, address, rider, JSON.stringify([{ id: Number(id), status, riderId }]),
  ]);
  await asRole("rider", "select rider_delivery('0001','delivering')");
  await asRole("rider", "select rider_delivery('0001','delivered',true)");
  assert.deepEqual(await summary("0001", first.token), saved);
  assert.equal((await asRole("staff", "select get_staff_dispatch('2026-12-29') as data")).data.orders.length, 0);
  const totals = "select get_staff_sales_totals($1,$2,$3) as report";
  for (const [group, period] of [["day", "2026-12-29"], ["month", "2026-12"]]) {
    const args = ["2025-12-31T16:00:00Z", "2026-12-31T16:00:00Z", group];
    const { report } = await asRole("staff", totals, args);
    assert.deepEqual(report.periods, [{ period, paid_orders: 1, sales_sen: 2000 }]);
    assert.equal(report.food_sen, 1800);
    // The historical 0004 fixture and the second checkout are both unpaid.
    assert.equal(report.statuses.awaiting_receipt, 2);
    await assert.rejects(asRole("rider", totals, args), { code: "42501" });
  }
});
