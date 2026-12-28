// Run with Node 24, pg on NODE_PATH and PGPORT set to a disposable loopback cluster.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { db, request, setupDatabase, sql, submit } from "./postgres-test.mjs";

const historical = ["not_started", "preparing", "ready_for_delivery", "out_for_delivery", "received_by_customer"];
const staffId = "61035976-43c3-4013-80f4-164e76393a47";
const legacy = new Map();

async function asUser(role, work) {
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: staffId, app_metadata: { role } }),
    ]);
    const result = await work(client);
    await client.query("commit");
    return result;
  } finally {
    await client.query("rollback");
    client.release();
  }
}

async function createOrder() {
  const customer = request();
  const { order_reference: reference } = await submit(customer);
  const { rows } = await db.query("select id from orders where reference = $1", [reference]);
  return { id: rows[0].id, reference, token: customer.token };
}

async function upload({ reference, token }, paymentReference) {
  const grant = await db.query("select create_customer_receipt_upload_grant($1,$2,'png') as id", [reference, token]);
  const id = grant.rows[0].id;
  const path = reference + "/" + id + "/receipt.png";
  assert.equal((await db.query("select can_upload_payment_receipt($1) as allowed", [path])).rows[0].allowed, true);
  await db.query("insert into storage.objects values ('payment-receipts',$1)", [path]);
  await db.query("select attach_customer_payment_receipt($1,$2,$3,$4,$5)", [reference, path, paymentReference, token, id]);
}

async function review(order, action, reason = null) {
  await asUser("staff", (client) => client.query("select review_payment($1,$2,$3)", [order.id, action, reason]));
}

async function advance(order, next, role = "staff") {
  const { rows } = await asUser(role, (client) =>
    client.query("select advance_order_fulfillment($1,$2) as status", [order.id, next]),
  );
  return rows[0].status;
}

async function tracking(order, token = order.token) {
  const { rows } = await db.query("select * from get_customer_order_tracking($1,$2)", [order.reference, token]);
  return rows[0];
}

async function metadata(order) {
  const { rows } = await db.query(
    "select fulfillment_status, fulfillment_updated_at, fulfillment_updated_by from orders where id = $1",
    [order.id],
  );
  return rows[0];
}

before(async () => {
  await setupDatabase();
  // Drive the real 0009 workflow before upgrading, so all timestamps are genuine.
  for (const [index, status] of historical.entries()) {
    const order = await createOrder();
    await upload(order, "BANK" + (1000 + index));
    await review(order, "verify");
    for (const step of historical.slice(1, index + 1)) await advance(order, step);
    legacy.set(status, order);
  }
  await db.query(sql("0012_sequential_order_references.sql"));
  const oldRows = (await db.query("select * from orders order by id")).rows;
  await db.query(sql("0013_simplified_delivery_tracking.sql"));
  assert.deepEqual((await db.query("select * from orders order by id")).rows, oldRows);
});

test("preserves historical progress and only accepts the next delivery action", async () => {
  for (const [status, order] of legacy) {
    assert.match(order.reference, /^KP-/);
    assert.equal((await tracking(order)).fulfillment_status, status);
    const before = await metadata(order);
    assert.equal(await tracking(order, request().token), undefined);
    if (status === "received_by_customer") {
      await assert.rejects(advance(order, "delivered"), /Fulfillment status changed/);
      await assert.rejects(advance(order, "delivering"), /Fulfillment status changed/);
      assert.deepEqual(await metadata(order), before);
      continue;
    }
    if (status === "out_for_delivery") {
      await assert.rejects(advance(order, "delivering"), /Fulfillment status changed/);
      assert.deepEqual(await metadata(order), before);
    } else {
      await assert.rejects(advance(order, "delivered"), /Fulfillment status changed/);
      assert.deepEqual(await metadata(order), before);
      assert.equal(await advance(order, "delivering"), "delivering");
    }
    assert.equal(await advance(order, "delivered"), "delivered");
    assert.equal((await tracking(order)).fulfillment_status, "delivered");
  }
});

test("blocks dispatch before verification and supports rejection and corrected receipt upload", async () => {
  const order = await createOrder();
  assert.equal(order.reference, "0001");
  assert.equal((await tracking(order)).payment_status, "awaiting_receipt");
  await assert.rejects(advance(order, "delivering"), /Order payment is not verified/);
  await upload(order, "BANK1234");
  assert.equal((await tracking(order)).payment_status, "pending_review");
  await assert.rejects(advance(order, "delivering"), /Order payment is not verified/);
  await review(order, "reject", "wrong_amount");
  assert.deepEqual(await tracking(order), {
    payment_status: "rejected", fulfillment_status: "not_started",
    rejection_reason: "wrong_amount", rejection_note: null, can_upload_receipt: true,
  });
  await assert.rejects(advance(order, "delivering"), /Order payment is not verified/);
  await upload(order, "BANK5678");
  assert.equal((await tracking(order)).payment_status, "pending_review");
  await assert.rejects(advance(order, "delivering"), /Order payment is not verified/);
  await review(order, "verify");
  assert.equal((await tracking(order)).payment_status, "verified");
  assert.equal(await tracking(order, request().token), undefined);
  assert.equal(await advance(order, "delivering"), "delivering");
  assert.equal((await tracking(order)).fulfillment_status, "delivering");
  await assert.rejects(review(order, "undo"), { code: "22023" });
  assert.equal(await advance(order, "delivered"), "delivered");
  assert.equal((await tracking(order)).fulfillment_status, "delivered");
});

test("rejects unauthorized, obsolete, skipped and backward actions at the database boundary", async () => {
  const order = await createOrder();
  await upload(order, "BANK4567");
  await review(order, "verify");
  await assert.rejects(advance(order, "delivering", "rider"), { code: "42501" });
  await assert.rejects(asUser("staff", async (client) => {
    await client.query(`set local request.jwt.claims = '{"app_metadata":{"role":"staff"}}'`);
    await client.query("select advance_order_fulfillment($1,'delivering')", [order.id]);
  }), { code: "42501" });
  await assert.rejects(advance(order, "delivering", "customer"), { code: "42501" });
  await assert.rejects(db.query("select advance_order_fulfillment($1,'delivering')", [order.id]), { code: "42501" });
  await assert.rejects(asUser("staff", (client) =>
    client.query("update orders set fulfillment_status = 'delivering' where id = $1", [order.id]),
  ), { code: "42501" });
  for (const status of [...historical, null]) {
    await assert.rejects(advance(order, status), /Invalid fulfillment status/);
  }
  await assert.rejects(advance(order, "delivered"), /Fulfillment status changed/);
  assert.equal((await metadata(order)).fulfillment_updated_at, null);
  await assert.rejects(db.query("update orders set fulfillment_status = 'delivering' where id = $1", [order.id]), { code: "42501" });
  assert.equal(await advance(order, "delivering"), "delivering");
  const dispatched = await metadata(order);
  assert.ok(dispatched.fulfillment_updated_at instanceof Date);
  assert.equal(dispatched.fulfillment_updated_by, staffId);
  await assert.rejects(advance(order, "delivering"), /Fulfillment status changed/);
  await assert.rejects(db.query("update orders set fulfillment_status = 'not_started' where id = $1", [order.id]), { code: "42501" });
  assert.deepEqual(await metadata(order), dispatched);
  await advance(order, "delivered");
  const complete = await metadata(order);
  await assert.rejects(advance(order, "delivering"), /Fulfillment status changed/);
  await assert.rejects(advance(order, "delivered"), /Fulfillment status changed/);
  assert.deepEqual(await metadata(order), complete);
});

test("simultaneous staff actions change each stage exactly once", async () => {
  const order = await createOrder();
  await upload(order, "BANK7890");
  await review(order, "verify");
  for (const next of ["delivering", "delivered"]) {
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => advance(order, next)));
    assert.equal(results.filter((r) => r.status === "fulfilled" && r.value === next).length, 1);
    assert.equal(results.filter((r) => r.status === "rejected" && r.reason.message === "Fulfillment status changed").length, 5);
    assert.equal((await tracking(order)).fulfillment_status, next);
  }
});
