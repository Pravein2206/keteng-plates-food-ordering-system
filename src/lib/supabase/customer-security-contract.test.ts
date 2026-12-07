import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/0008_secure_customer_receipt_reupload.sql"),
  "utf8",
).toLowerCase();

function getFunctionBody(name: string): string {
  const definitionStart = migration.indexOf(`create function public.${name}(`);
  expect(definitionStart).toBeGreaterThanOrEqual(0);

  const bodyStart = migration.indexOf("as $function$", definitionStart);
  const bodyEnd = migration.indexOf("$function$;", bodyStart);
  expect(bodyStart).toBeGreaterThan(definitionStart);
  expect(bodyEnd).toBeGreaterThan(bodyStart);
  return migration.slice(bodyStart, bodyEnd);
}

describe("migration 0008 customer-access security contract", () => {
  test("public customer RPCs hash the raw token before comparing the private digest", () => {
    const names = [
      "submit_order_with_customer_access_token",
      "get_customer_payment_status",
      "create_customer_receipt_upload_grant",
      "attach_customer_payment_receipt",
    ];

    for (const name of names) {
      const body = getFunctionBody(name);
      expect(body).toContain(
        "extensions.digest(pg_catalog.convert_to(p_customer_access_token, 'utf8'), 'sha256')",
      );
    }

    expect(migration).not.toContain("p_customer_access_token_hash");
    expect(migration).toContain("access.token_hash = v_customer_access_token_hash");
  });

  test("does not grant legacy duplicate orders a new customer credential", () => {
    const body = getFunctionBody("submit_order_with_customer_access_token");
    expect(body).toMatch(/if v_outcome = 'created' then[\s\S]*insert into public\.order_customer_access/);
    expect(body).toMatch(/if v_existing_hash is null or v_existing_hash is distinct from v_customer_access_token_hash/);
  });

  test("limits upload grants to five per order per rolling 24 hours without deleting receipt objects", () => {
    const body = getFunctionBody("create_customer_receipt_upload_grant");
    expect(body).toContain("created_at >= v_now - interval '24 hours'");
    expect(body).toContain("if v_upload_attempts >= 5 then");
    expect(migration).not.toMatch(/delete\s+from\s+storage\.objects/i);
  });

  test("requires the US06 rejection constraint before installing the follow-up", () => {
    expect(migration).toContain("apply migration 0007_reject_unpaid_orders.sql before migration 0008");
    expect(migration).toContain("apply migration 0006_customer_messaged.sql before migration 0008");
  });
});
