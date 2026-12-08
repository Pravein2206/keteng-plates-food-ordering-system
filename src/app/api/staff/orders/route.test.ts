import { beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "./route";

const getStaffOrders = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
let loadFails = false;
vi.mock("@/lib/staff-orders", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/staff-orders")>();
  return {
    ...original,
    getStaffOrders: async (...args: unknown[]) => {
      if (loadFails) throw new original.StaffOrdersLoadError();
      return getStaffOrders(...args);
    },
  };
});

const get = (query: string) => GET(new Request(`http://localhost/api/staff/orders${query}`));

beforeEach(() => {
  getStaffOrders.mockReset();
  loadFails = false;
});

describe("GET /api/staff/orders", () => {
  test("rejects a bad date or status before touching the database", async () => {
    expect((await get("?date=2026-02-30")).status).toBe(400);
    expect((await get("?date=2026-12-05&status=paid")).status).toBe(400);
    expect(getStaffOrders).not.toHaveBeenCalled();
  });

  test("refuses users who are not staff", async () => {
    getStaffOrders.mockResolvedValue(null);
    expect((await get("?date=2026-12-05")).status).toBe(401);
  });

  test("returns only a fingerprint, never customer details", async () => {
    getStaffOrders.mockResolvedValue([
      {
        id: 4,
        payment_status: "verified",
        fulfillment_status: "not_started",
        reviewed_at: null,
        customer_messaged_at: null,
        customer_full_name: "Test Name",
        phone_number: "+60120000000",
      },
    ]);
    const response = await get("?date=2026-12-05&status=verified");
    expect(getStaffOrders).toHaveBeenCalledWith({}, { date: "2026-12-05", status: "verified" });
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ fingerprint: "4:verified:not_started::" });
    expect(text).not.toMatch(/Test Name|6012/);
  });

  test("reports a load failure as 503", async () => {
    loadFails = true;
    expect((await get("?date=2026-12-05")).status).toBe(503);
  });
});
