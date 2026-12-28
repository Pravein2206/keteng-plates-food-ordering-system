// Run with Node 24 and pg installed (or on NODE_PATH) against a disposable
// loopback PostgreSQL cluster. Set PGPORT. This suite creates its own database.
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";

const { Pool } = createRequire(import.meta.url)("pg");
const port = Number(process.env.PGPORT);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Set the local test PGPORT");
const config = { host: "127.0.0.1", port, user: "postgres", database: "postgres" };
const admin = new Pool(config);
const database = "test_references_" + randomBytes(8).toString("hex");
const db = new Pool({ ...config, database, max: 20, statement_timeout: 10000 });
const migrations = new URL("../migrations/", import.meta.url);
const sql = (file) => readFileSync(new URL(file, migrations), "utf8");
const migration = sql("0012_sequential_order_references.sql");
const request = () => ({ key: randomUUID(), token: randomBytes(32).toString("hex") });
const legacy = request();
const first = request();

async function submit({ key, token }, quantity = 1, client = db) {
  const { rows } = await client.query(
    "select * from public.submit_order_with_customer_access_token($1, $2, $3, $4)",
    [key, JSON.stringify([{ item_id: 1, quantity }]), {
      fullName: "Test", phoneNumber: "+60123456789", address: "Test Street", deliveryBatchId: "lunch-1",
    }, token],
  );
  return rows[0];
}

before(async () => {
  await admin.query("create database " + database);
  // Minimal Supabase auth and storage interfaces for the real migrations.
  await db.query(`
    do $$ begin
      if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    end $$;
    create schema auth;
    create function auth.jwt() returns jsonb language sql as $$
      select current_setting('request.jwt.claims', true)::jsonb
    $$;
    create function auth.uid() returns uuid language sql as $$ select gen_random_uuid() $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql as $$
      select (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'), 1)-1]
    $$;
    create function storage.extension(text) returns text language sql as $$ select split_part($1, '.', -1) $$;
  `);
  for (const file of readdirSync(migrations).sort()) {
    if (!/^000[1-9]_.*\.sql$/.test(file)) continue;
    if (file.startsWith("0002_")) {
      await db.query("insert into menu_categories(name, sort_order) values ('Main', 1)");
      await db.query("insert into menu_items(category_id, code, name, price_sen, sort_order) values (1,'M1','Rice',1500,1)");
      continue;
    }
    await db.query(sql(file));
    if (file.startsWith("0004_")) {
      await db.query(`insert into orders (idempotency_key, idempotency_payload, customer_full_name,
        phone_number, delivery_address, delivery_batch_id, delivery_batch_label, total_sen)
        values (gen_random_uuid(), '{}', 'Test', '0123456789', 'Street', 'lunch-1', 'Lunch 1', 1700)`);
    }
  }
  await submit(legacy);
});

after(async () => {
  await db.end();
  await admin.query("drop database if exists " + database);
  await admin.end();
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
    await client.query(`set request.jwt.claims = '{"app_metadata":{"role":"staff"}}'`);
    await client.query("select review_payment($1,'verify')", [rows[0].id]);
    assert.equal((await client.query("select * from get_customer_order_tracking($1,$2)", [ref, order.token])).rows[0].payment_status, "verified");
  } finally {
    await client.query("reset role");
    client.release();
  }
});
