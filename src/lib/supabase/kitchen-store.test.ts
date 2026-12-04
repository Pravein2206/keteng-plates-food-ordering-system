import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getKitchenTotals, KitchenLoadError } from "@/lib/supabase/kitchen-store";

function fakeClient(options: { staff?: boolean; ordersError?: boolean } = {}) {
  const ordersQuery = {
    in: vi.fn(),
    gte: vi.fn(),
    lt: vi.fn(),
  };
  ordersQuery.in.mockReturnValue(ordersQuery);
  ordersQuery.gte.mockReturnValue(ordersQuery);
  ordersQuery.lt.mockResolvedValue(
    options.ordersError
      ? { data: null, error: { message: "boom" } }
      : {
          data: [
            {
              delivery_batch_id: "lunch-1",
              delivery_batch_label: "Lunch 1",
              payment_status: "verified",
              order_items: [{ menu_item_id: 1, item_name: "Test Rice", quantity: 2 }],
            },
          ],
          error: null,
        },
  );

  const from = vi.fn((table: string) => {
    if (table === "orders") return { select: vi.fn().mockReturnValue(ordersQuery) };
    if (table === "delivery_batches") {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [{ id: "lunch-1", label: "Lunch 1", sort_order: 1, enabled: true, cutoff_date: null, cutoff_time: null }],
            error: null,
          }),
        }),
      };
    }
    // menu_categories
    return {
      select: vi.fn().mockResolvedValue({
        data: [
          {
            id: 1,
            name: "Test Mains",
            kind: "main",
            sort_order: 1,
            menu_items: [{ id: 1, code: "T1", name: "Test Rice", price_sen: 800, is_available: true, sort_order: 1 }],
          },
        ],
        error: null,
      }),
    };
  });

  const client = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "u", app_metadata: options.staff === false ? {} : { role: "staff" } } },
        error: null,
      }),
    },
    from,
  } as unknown as SupabaseClient;
  return { client, from, ordersQuery };
}

describe("getKitchenTotals", () => {
  test("returns null and reads nothing for a non-staff user", async () => {
    const { client, from } = fakeClient({ staff: false });
    await expect(getKitchenTotals(client, "2026-12-05")).resolves.toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  test("loads only verified and waiting orders from that Malaysian day", async () => {
    const { client, ordersQuery } = fakeClient();
    const totals = await getKitchenTotals(client, "2026-12-05");

    expect(ordersQuery.in).toHaveBeenCalledWith("payment_status", ["verified", "pending_review"]);
    expect(ordersQuery.gte).toHaveBeenCalledWith("created_at", "2026-12-04T16:00:00.000Z");
    expect(ordersQuery.lt).toHaveBeenCalledWith("created_at", "2026-12-05T16:00:00.000Z");
    expect(totals?.batches[0]).toMatchObject({ label: "Lunch 1", verifiedOrders: 1 });
    expect(totals?.batches[0].groups[0]).toMatchObject({ label: "Mains", items: [{ name: "Test Rice", verified: 2 }] });
  });

  test("reports a load error when orders cannot be read", async () => {
    const { client } = fakeClient({ ordersError: true });
    await expect(getKitchenTotals(client, "2026-12-05")).rejects.toBeInstanceOf(KitchenLoadError);
  });
});
