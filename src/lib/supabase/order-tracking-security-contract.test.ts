import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/0009_order_tracking.sql"),
  "utf8",
).toLowerCase();

function getFunctionDefinition(name: string) {
  const definitionStart = migration.indexOf(`create function public.${name}(`);
  expect(definitionStart).toBeGreaterThanOrEqual(0);
  const bodyStart = migration.indexOf("as $function$", definitionStart);
  const bodyEnd = migration.indexOf("$function$;", bodyStart);
  expect(bodyStart).toBeGreaterThan(definitionStart);
  expect(bodyEnd).toBeGreaterThan(bodyStart);
  return {
    declaration: migration.slice(definitionStart, bodyStart),
    body: migration.slice(bodyStart, bodyEnd),
  };
}

describe("migration 0009 database security contract", () => {
  test("requires the US05/US06/secure-token migrations and preserves existing order rows", () => {
    expect(migration).toContain("apply migrations 0005 through 0008 before migration 0009");
    expect(migration).toContain("add column fulfillment_status text not null default 'not_started'");
    expect(migration).not.toMatch(/delete\s+from\s+public\.orders/i);
    expect(migration).not.toMatch(/update\s+public\.orders\s+set\s+payment_status\s*=/i);
  });

  test("customer lookup hashes the raw token and returns status data without personal or receipt fields", () => {
    const { declaration, body } = getFunctionDefinition("get_customer_order_tracking");
    expect(declaration).toContain("security definer");
    expect(declaration).toContain("set search_path = ''");
    expect(declaration.match(/returns table\s*\(([^)]+)\)/)?.[1].split(",").map((column) => column.trim())).toEqual([
      "payment_status text",
      "fulfillment_status text",
      "rejection_reason text",
      "rejection_note text",
      "can_upload_receipt boolean",
    ]);
    expect(body).toContain(
      "extensions.digest(pg_catalog.convert_to(p_customer_access_token, 'utf8'), 'sha256')",
    );
    expect(body).toContain("access.token_hash = v_customer_access_token_hash");
    expect(body).toMatch(/where orders\.reference = p_order_reference\s+and access\.token_hash = v_customer_access_token_hash/);
    expect(body).toContain("orders.fulfillment_status");
    expect(body).toContain("orders.receipt_path is not null");
    expect(body).toMatch(/orders\.rejection_reason = 'other'\s+then orders\.rejection_note\s+else null/);
    expect(body).not.toMatch(/customer_full_name|phone_number|delivery_address|payment_reference/);
    expect(body).not.toMatch(/orders\.receipt_path(?!\s+is\s+(?:not\s+)?null)/);
    expect(migration).toContain(
      "grant execute on function public.get_customer_order_tracking(text, text) to anon, authenticated",
    );
  });

  test("staff transition RPC verifies role, payment, row lock, and a valid requested stage", () => {
    const { declaration, body } = getFunctionDefinition("advance_order_fulfillment");
    expect(declaration).toContain("security definer");
    expect(body).toContain("auth.jwt() -> 'app_metadata' ->> 'role'");
    expect(body).toContain("auth.uid() is null");
    expect(body).toContain("for update");
    expect(body).toContain("v_payment_status <> 'verified'");
    expect(body).toContain("p_next_status is null or p_next_status not in");
    expect(body).toMatch(/if p_next_status = v_fulfillment_status then\s+return v_fulfillment_status/);
    expect(body).toMatch(/update public\.orders\s+set fulfillment_status = p_next_status\s+where id = p_order_id/);
    expect(migration).toContain(
      "grant execute on function public.advance_order_fulfillment(bigint, text) to authenticated",
    );
    expect(migration).toContain(
      "revoke all on function public.advance_order_fulfillment(bigint, text) from public, anon",
    );
  });

  test("the order trigger enforces the exact next stage and records the staff account and time", () => {
    const { body } = getFunctionDefinition("check_order_fulfillment_transition");
    expect(body).toContain("v_staff_id uuid := auth.uid()");
    expect(body).toContain("auth.jwt() -> 'app_metadata' ->> 'role'");
    expect(body).toContain("old.payment_status <> 'verified' or new.payment_status <> 'verified'");
    expect(body).toMatch(/case old\.fulfillment_status\s+when 'not_started' then 'preparing'\s+when 'preparing' then 'ready_for_delivery'\s+when 'ready_for_delivery' then 'out_for_delivery'\s+when 'out_for_delivery' then 'received_by_customer'\s+else null/);
    expect(body).toContain("v_expected_next_status is null or new.fulfillment_status is distinct from v_expected_next_status");
    expect(body).toContain("new.fulfillment_updated_at := pg_catalog.clock_timestamp()");
    expect(body).toContain("new.fulfillment_updated_by := v_staff_id");
    expect(migration).toMatch(/before update of fulfillment_status on public\.orders\s+for each row\s+when \(old\.fulfillment_status is distinct from new\.fulfillment_status\)\s+execute function public\.check_order_fulfillment_transition\(\)/);
  });

  test("constraints block unverified fulfillment and payment undo after preparation", () => {
    expect(migration).toContain("orders_fulfillment_requires_verified_payment");
    expect(migration).toContain("orders_fulfillment_metadata_matches_status");
    const { body } = getFunctionDefinition("prevent_payment_undo_after_preparation");
    expect(body).toContain("old.fulfillment_status <> 'not_started'");
    expect(body).toContain("old.payment_status = 'verified'");
    expect(body).toContain("new.payment_status is distinct from old.payment_status");
    expect(body).toContain("payment status cannot be undone after preparation starts");
    expect(migration).toContain("before update of payment_status on public.orders");
  });
});
