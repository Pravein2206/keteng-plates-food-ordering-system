import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { after } from "node:test";

const { Pool } = createRequire(import.meta.url)("pg");
const port = Number(process.env.PGPORT);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Set the local test PGPORT");
const config = { host: "127.0.0.1", port, user: "postgres", database: "postgres" };
const admin = new Pool(config);
const database = "test_orders_" + randomBytes(8).toString("hex");
export const db = new Pool({ ...config, database, max: 20, statement_timeout: 10000 });
const migrations = new URL("../migrations/", import.meta.url);
export const sql = (file) => readFileSync(new URL(file, migrations), "utf8");
export const request = () => ({ key: randomUUID(), token: randomBytes(32).toString("hex") });

export async function submit({ key, token }, quantity = 1, client = db) {
  const { rows } = await client.query(
    "select * from public.submit_order_with_customer_access_token($1, $2, $3, $4)",
    [key, JSON.stringify([{ item_id: 1, quantity }]), {
      fullName: "Test", phoneNumber: "+60123456789", address: "Test Street", deliveryBatchId: "lunch-1",
    }, token],
  );
  return rows[0];
}

export async function setupDatabase({ useSeed = false } = {}) {
  // Suites may start together. Serialize creation of cluster-wide roles.
  await admin.query(`
    begin;
    select pg_advisory_xact_lock(9013);
    do $$ begin
      if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    end $$;
    commit;
  `);
  await admin.query("create database " + database);
  // Minimal Supabase auth and storage interfaces for the real migrations.
  await db.query(`
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb,
      deleted_at timestamptz, banned_until timestamptz);
    create function auth.jwt() returns jsonb language sql as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb
    $$;
    create function auth.uid() returns uuid language sql as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage, auth to authenticated;
    grant select on storage.objects to authenticated;
    create function storage.foldername(text) returns text[] language sql as $$
      select (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'), 1)-1]
    $$;
    create function storage.extension(text) returns text language sql as $$ select split_part($1, '.', -1) $$;
  `);
  for (const file of readdirSync(migrations).sort()) {
    if (!/^00(?:0[1-9]|1[01])_.*\.sql$/.test(file)) continue;
    if (!useSeed && file.startsWith("0002_")) {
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
}

after(async () => {
  await db.end();
  await admin.query("drop database if exists " + database);
  await admin.end();
});
