import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getStaffOrders, parseOrderId } from "@/lib/staff-orders";

describe("parseOrderId", () => {
  test("accepts positive whole numbers only", () => {
    expect(parseOrderId("7")).toBe(7);
    expect(parseOrderId("123456")).toBe(123456);
    for (const value of ["0", "-1", "1.5", "07", "abc", "", "99999999999999999"]) {
      expect(parseOrderId(value)).toBeNull();
    }
  });
});

describe("getStaffOrders status filter", () => {
  function staffClient() {
    const result = { data: [], error: null };
    const eq = vi.fn().mockResolvedValue(result);
    const order = vi.fn().mockReturnValue({ eq, then: (resolve: (value: typeof result) => void) => resolve(result) });
    const select = vi.fn().mockReturnValue({ order });
    const client = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "staff", app_metadata: { role: "staff" } } },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({ select }),
    } as unknown as SupabaseClient;
    return { client, eq, select };
  }

  test("filters by payment status when one is given", async () => {
    const { client, eq, select } = staffClient();
    await expect(getStaffOrders(client, "pending_review")).resolves.toEqual([]);
    expect(eq).toHaveBeenCalledWith("payment_status", "pending_review");
    expect(select.mock.calls[0][0]).toContain("payment_status");
  });

  test("returns every order without a filter", async () => {
    const { client, eq } = staffClient();
    await expect(getStaffOrders(client)).resolves.toEqual([]);
    expect(eq).not.toHaveBeenCalled();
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
