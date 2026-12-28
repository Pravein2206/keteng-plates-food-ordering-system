import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveSalesPeriod } from "@/lib/sales-report";
import { getSalesReport, SalesLoadError } from "./sales-store";

vi.mock("@/lib/delivery-batch-store", () => ({
  getDeliveryBatches: async () => [{ id: "lunch-1", label: "Lunch 1" }],
}));

const today = "2026-12-28";
const row = {
  delivery_batch_id: "lunch-1",
  delivery_batch_label: "Lunch 1",
  payment_status: "verified",
  total_sen: 1000,
  order_items: [{ menu_item_id: 1, item_code: "T1", item_name: "Test Rice", quantity: 1, line_total_sen: 800 }],
};

function fakeClient({ role = "staff", rows = 1, failing = false } = {}) {
  const range = vi.fn(async (from: number, to: number) =>
    failing
      ? { data: null, error: { message: "down" } }
      : { data: Array.from({ length: Math.max(0, Math.min(rows, to + 1) - from) }, () => row), error: null },
  );
  const query = { gte: vi.fn(), lt: vi.fn(), order: vi.fn(), range };
  query.gte.mockReturnValue(query);
  query.lt.mockReturnValue(query);
  query.order.mockReturnValue(query);
  const from = vi.fn(() => ({ select: () => query }));
  const rpc = vi.fn(async () =>
    failing
      ? { data: null, error: { message: "down" } }
      : { data: { periods: [], statuses: {}, food_sen: 0, top_items: [] }, error: null },
  );
  const auth = { getUser: async () => ({ data: { user: { app_metadata: { role } } }, error: null }) };
  return { client: { auth, from, rpc } as unknown as SupabaseClient, from, rpc, query };
}

describe("getSalesReport", () => {
  test("people who are not staff get nothing", async () => {
    const { client, from, rpc } = fakeClient({ role: "rider" });
    expect(await getSalesReport(client, resolveSalesPeriod("day", today, today))).toBeNull();
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  test("a day asks for exactly that Malaysia day and reads every order", async () => {
    const { client, query } = fakeClient({ rows: 1001 });
    const result = await getSalesReport(client, resolveSalesPeriod("day", today, today));
    expect(query.gte).toHaveBeenCalledWith("created_at", "2026-12-27T16:00:00.000Z");
    expect(query.lt).toHaveBeenCalledWith("created_at", "2026-12-28T16:00:00.000Z");
    expect(result?.orders).toHaveLength(1001);
    expect(result?.report.salesSen).toBe(1_001_000);
  });

  test("a month is grouped by day and a year by month", async () => {
    const { client, rpc } = fakeClient();
    await getSalesReport(client, resolveSalesPeriod("month", "2026-12", today));
    await getSalesReport(client, resolveSalesPeriod("year", "2026", today));
    expect(rpc.mock.calls.map((call) => (call as unknown as [string, { p_group_by: string }])[1].p_group_by)).toEqual(["day", "month"]);
  });

  test.each(["day", "month"])("a failed %s report is an error, not an empty report", async (view) => {
    const { client } = fakeClient({ failing: true });
    await expect(getSalesReport(client, resolveSalesPeriod(view, undefined, today))).rejects.toThrow(SalesLoadError);
  });
});
