// Run with Node 24 and pg installed (or on NODE_PATH) against a disposable
// loopback PostgreSQL cluster. Set PGPORT. This suite creates its own database.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { db, request, setupDatabase, sql, submit } from "./postgres-test.mjs";

const migration = sql("0012_sequential_order_references.sql");
const legacy = request();
const first = request();

before(async () => {
  await setupDatabase();
  await submit(legacy);
});

test("migration refuses an occupied numeric range and preserves both historical formats", async () => {
  const old = (await db.query("select * from orders order by id")).rows;
  assert.match(old[0].reference, /^KP-[A-F0-9]{32}$/);
  assert.match(old[1].reference, /^KP-\w{4}-\w{4}-\w{4}$/);
  const client = await db.connect();
  try {
    await client.query("update orders set reference = '0001' where id = 1");
    await assert.rejects(client.query(migration), /Numeric order references already exist/);
    await client.query("rollback");
    await client.query("update orders set reference = $1 where id = 1", [old[0].reference]);
    await client.query(migration);
  } finally {
    client.release();
  }
  assert.deepEqual((await db.query("select * from orders order by id")).rows, old);
  assert.equal((await submit(legacy)).order_reference, old[1].reference);
  assert.equal((await db.query("select * from get_customer_order_tracking($1, $2)", [old[1].reference, legacy.token])).rowCount, 1);
});

test("concurrent checkouts allocate consecutive unique strings and retries reuse the same total", async () => {
  const attempts = [first, ...Array.from({ length: 11 }, request)];
  const results = await Promise.all(attempts.map((order) => submit(order)));
  assert.deepEqual(results.map((r) => r.order_reference).sort(),
    attempts.map((_, i) => String(i + 1).padStart(4, "0")));
  const retry = await submit(first);
  assert.deepEqual(retry, { ...results[0], outcome: "duplicate" });
  assert.equal((await submit(first, 2)).outcome, "conflict");
  assert.equal((await db.query("select count(*) from order_items")).rows[0].count, "13");
});

test("contending requests with the same key consume only one number", async () => {
  const order = request();
  const lock = await db.connect();
  try {
    await lock.query("begin");
    await lock.query("select * from order_reference_counter for update");
    const concurrent = Promise.all(Array.from({ length: 8 }, () => submit(order)));
    // Let all requests pass the initial idempotency check before releasing the counter.
    let waiting = 0;
    for (let i = 0; i < 100 && waiting < 8; i++) {
      const { rows } = await db.query(
        "select count(*) from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()",
      );
      waiting = Number(rows[0].count);
      if (waiting < 8) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await lock.query("commit");
    const results = await concurrent;
    assert.equal(waiting, 8);
    assert.equal(results.filter((r) => r.outcome === "created").length, 1);
    assert.ok(results.every((r) => r.order_reference === "0013" && r.total_sen === "1700"));
  } finally {
    await lock.query("rollback");
    lock.release();
  }
  assert.equal((await submit(request())).order_reference, "0014");
});

test("rollback and a failed token registration restore the counter and order rows", async () => {
  const client = await db.connect();
  const order = request();
  try {
    await client.query("begin");
    assert.equal((await submit(order, 1, client)).order_reference, "0015");
    await client.query("rollback");
  } finally {
    client.release();
  }
  await assert.rejects(submit({ ...order, token: first.token }), { code: "23505" });
  assert.equal((await submit(order)).order_reference, "0015");
  assert.equal((await db.query("select count(*) from orders where idempotency_key = $1", [order.key])).rows[0].count, "1");
});

test("the unique constraint prevents collisions and the counter grows past 9999", async () => {
  await assert.rejects(db.query("insert into orders (reference) values ('9999')"), { code: "22023" });
  await db.query("update order_reference_counter set last_number = 0");
  await assert.rejects(submit(request()), { code: "23505", constraint: "orders_reference_key" });
  await db.query("update order_reference_counter set last_number = 9998");
  assert.equal((await submit(request())).order_reference, "9999");
  assert.equal((await submit(request())).order_reference, "10000");
});

test("guests cannot allocate directly, inspect the counter, or access another customer's order", async () => {
  const client = await db.connect();
  try {
    await client.query("set role anon");
    await assert.rejects(client.query("select * from order_reference_counter"), { code: "42501" });
    await assert.rejects(client.query("update order_reference_counter set last_number = 0"), { code: "42501" });
    await assert.rejects(client.query("select * from orders"), { code: "42501" });
    await assert.rejects(client.query("select assign_order_reference()"), { code: "42501" });
    await assert.rejects(client.query("select * from submit_order(null,null,null)"), { code: "42501" });
    const order = request();
    const { order_reference: ref } = await submit(order, 1, client);
    for (const fn of ["get_customer_order_tracking", "get_customer_payment_status"]) {
      const lookup = (token) => client.query("select * from " + fn + "($1,$2)", [ref, token]);
      assert.equal((await lookup(order.token)).rowCount, 1);
      assert.equal((await lookup(first.token)).rowCount, 0);
    }
    await assert.rejects(submit({ ...order, token: first.token }, 1, client), { code: "42501" });
    await assert.rejects(client.query("select create_customer_receipt_upload_grant($1,$2,'png')", [ref, first.token]), { code: "42501" });
    const grant = await client.query("select create_customer_receipt_upload_grant($1,$2,'png') as id", [ref, order.token]);
    const id = grant.rows[0].id;
    const path = ref + "/" + id + "/receipt.png";
    assert.equal((await client.query("select can_upload_payment_receipt($1) as allowed", [path])).rows[0].allowed, true);
    await client.query("reset role");
    await client.query("insert into storage.objects values ('payment-receipts',$1)", [path]);
    await client.query("set role anon");
    await client.query("select attach_customer_payment_receipt($1,$2,'BANK1234',$3,$4)", [ref, path, order.token, id]);
    assert.equal((await client.query("select * from get_customer_order_tracking($1,$2)", [ref, order.token])).rows[0].payment_status, "pending_review");
    await client.query("reset role");
    const { rows } = await client.query("select id, reference, payment_reference from orders where reference = $1", [ref]);
    assert.equal(rows[0].payment_reference, "BANK1234");
    await client.query("set role authenticated");
    await assert.rejects(client.query("select * from order_reference_counter"), { code: "42501" });
    assert.equal((await client.query("select * from orders")).rowCount, 0);
    await assert.rejects(client.query("select review_payment($1,'verify')", [rows[0].id]), { code: "42501" });
    await client.query(`set request.jwt.claims = '{"sub":"61035976-43c3-4013-80f4-164e76393a47","app_metadata":{"role":"staff"}}'`);
    await client.query("select review_payment($1,'verify')", [rows[0].id]);
    assert.equal((await client.query("select * from get_customer_order_tracking($1,$2)", [ref, order.token])).rows[0].payment_status, "verified");
  } finally {
    await client.query("reset role");
    client.release();
  }
});
