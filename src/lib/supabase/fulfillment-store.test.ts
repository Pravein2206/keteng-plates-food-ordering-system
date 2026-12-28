import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  advanceOrderFulfillment,
  FulfillmentAccessError,
  FulfillmentTransitionConflictError,
  FulfillmentUpdateError,
} from "@/lib/supabase/fulfillment-store";

function rpcClient(result: { data?: unknown; error?: { message: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: result.data ?? null, error: result.error ?? null });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("advanceOrderFulfillment", () => {
  test.each([
    "delivering",
    "delivered",
  ] as const)("persists the requested next stage: %s", async (nextStatus) => {
    const { client, rpc } = rpcClient({ data: nextStatus });
    await expect(advanceOrderFulfillment(client, 17, nextStatus)).resolves.toBe(nextStatus);
    expect(rpc).toHaveBeenCalledWith("advance_order_fulfillment", {
      p_order_id: 17,
      p_next_status: nextStatus,
    });
  });

  test.each(["Fulfillment status changed", "Order payment is not verified", "Order not found"])(
    "reports rejected or stale transitions as conflicts: %s",
    async (message) => {
      const { client } = rpcClient({ error: { message } });
      await expect(advanceOrderFulfillment(client, 17, "delivering")).rejects.toBeInstanceOf(
        FulfillmentTransitionConflictError,
      );
    },
  );

  test("rejects a response that does not confirm the requested update", async () => {
    const { client } = rpcClient({ data: "delivering" });
    await expect(advanceOrderFulfillment(client, 17, "delivered")).rejects.toBeInstanceOf(FulfillmentUpdateError);
  });

  test("surfaces database authorization and unexpected failures", async () => {
    const unauthorized = rpcClient({ error: { message: "Not allowed" } });
    await expect(advanceOrderFulfillment(unauthorized.client, 17, "delivering")).rejects.toBeInstanceOf(
      FulfillmentAccessError,
    );

    const failure = rpcClient({ error: { message: "database unavailable" } });
    await expect(advanceOrderFulfillment(failure.client, 17, "delivering")).rejects.toBeInstanceOf(
      FulfillmentUpdateError,
    );
  });
});
