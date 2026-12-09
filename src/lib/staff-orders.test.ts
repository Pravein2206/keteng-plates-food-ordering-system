import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getStaffOrders, ordersFingerprint, parseOrderId, type StaffOrder } from "@/lib/staff-orders";

describe("parseOrderId", () => {
  test("accepts positive whole numbers only", () => {
    expect(parseOrderId("7")).toBe(7);
    expect(parseOrderId("123456")).toBe(123456);
    for (const value of ["0", "-1", "1.5", "07", "abc", "", "99999999999999999"]) {
      expect(parseOrderId(value)).toBeNull();
    }
  });
});

describe("getStaffOrders filters", () => {
  // A fake query builder that records every filter call.
  function staffClient() {
    const read = vi.fn<() => { data: unknown; error: { code: string; message: string } | null }>()
      .mockReturnValue({ data: [], error: null });
    const query = {
      eq: vi.fn(() => query),
      gte: vi.fn(() => query),
      lt: vi.fn(() => query),
      order: vi.fn(() => query),
      then: (resolve: (value: ReturnType<typeof read>) => void) => resolve(read()),
    };
    const select = vi.fn().mockReturnValue(query);
    const client = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "staff", app_metadata: { role: "staff" } } },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({ select }),
    } as unknown as SupabaseClient;
    return { client, query, select, read };
  }

  test("filters by payment status when one is given", async () => {
    const { client, query, select } = staffClient();
    await expect(getStaffOrders(client, { status: "pending_review" })).resolves.toEqual([]);
    expect(query.eq).toHaveBeenCalledWith("payment_status", "pending_review");
    expect(select.mock.calls[0][0]).toContain("payment_status");
  });

  test("returns every order, newest first, without filters", async () => {
    const { client, query } = staffClient();
    await expect(getStaffOrders(client)).resolves.toEqual([]);
    expect(query.order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(query.eq).not.toHaveBeenCalled();
    expect(query.gte).not.toHaveBeenCalled();
  });

  test("limits the queue to one Malaysian day and keeps the status filter", async () => {
    const { client, query } = staffClient();
    await getStaffOrders(client, { date: "2026-12-05", status: "verified" });
    // 5 Dec in Malaysia runs from 4 Dec 16:00 UTC to 5 Dec 16:00 UTC.
    expect(query.gte).toHaveBeenCalledWith("created_at", "2026-12-04T16:00:00.000Z");
    expect(query.lt).toHaveBeenCalledWith("created_at", "2026-12-05T16:00:00.000Z");
    expect(query.eq).toHaveBeenCalledWith("payment_status", "verified");
    expect(query.order).toHaveBeenCalledWith("created_at", { ascending: false });
  });

  test("keeps the same queue filters before migration 0009 is available", async () => {
    const { client, query, select, read } = staffClient();
    read.mockReturnValueOnce({ data: null, error: { code: "42703", message: "column orders.fulfillment_status does not exist" } });
    read.mockReturnValueOnce({ data: [{ id: 4, payment_status: "verified" }], error: null });

    await expect(getStaffOrders(client, { date: "2026-12-05", status: "verified" })).resolves.toEqual([
      { id: 4, payment_status: "verified", fulfillment_status: null },
    ]);
    expect(select.mock.calls[0][0]).toContain("fulfillment_status");
    expect(select.mock.calls[1][0]).not.toContain("fulfillment_status");
    expect(query.gte).toHaveBeenNthCalledWith(2, "created_at", "2026-12-04T16:00:00.000Z");
    expect(query.eq).toHaveBeenNthCalledWith(2, "payment_status", "verified");
  });
});

describe("ordersFingerprint", () => {
  const order = (
    id: number,
    payment_status: StaffOrder["payment_status"],
    customer_messaged_at: string | null = null,
    fulfillment_status: StaffOrder["fulfillment_status"] = "not_started",
  ) => ({ id, payment_status, fulfillment_status, reviewed_at: null, customer_messaged_at }) as StaffOrder;

  test("changes when an order arrives or changes state, not otherwise", () => {
    const before = ordersFingerprint([order(1, "pending_review")]);
    expect(ordersFingerprint([order(1, "pending_review")])).toBe(before);
    expect(ordersFingerprint([order(2, "awaiting_receipt"), order(1, "pending_review")])).not.toBe(before);
    expect(ordersFingerprint([order(1, "verified")])).not.toBe(before);
    expect(ordersFingerprint([order(1, "verified", null, "preparing")])).not.toBe(
      ordersFingerprint([order(1, "verified")]),
    );
    expect(ordersFingerprint([order(1, "pending_review", "2026-12-05T01:00:00Z")])).not.toBe(before);
  });

  test("contains no customer details", () => {
    const withCustomer = { ...order(1, "verified"), customer_full_name: "Test Name", phone_number: "+60120000000" };
    expect(ordersFingerprint([withCustomer])).not.toMatch(/Test Name|6012/);
  });
});

describe("getStaffOrders", () => {
  test("does not query private orders for an unauthenticated or non-staff user", async () => {
    const getUser = vi.fn().mockResolvedValue({
      data: {
        user: {
          id: "test-user",
          app_metadata: {},
          user_metadata: { role: "staff" },
        },
      },
      error: null,
    });
    const from = vi.fn();
    const client = {
      auth: { getUser },
      from,
    } as unknown as SupabaseClient;

    await expect(getStaffOrders(client)).resolves.toBeNull();
    expect(getUser).toHaveBeenCalledOnce();
    expect(from).not.toHaveBeenCalled();
  });

  test("does not query orders when the authenticated staff check fails", async () => {
    const client = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: new Error("No active session"),
        }),
      },
      from: vi.fn(),
    } as unknown as SupabaseClient;

    await expect(getStaffOrders(client)).resolves.toBeNull();
    expect(client.from).not.toHaveBeenCalled();
  });
});
