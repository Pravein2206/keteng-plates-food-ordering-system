import type { SupabaseClient } from "@supabase/supabase-js";
import { isFulfillmentStatus, type FulfillmentStatus } from "@/lib/order-tracking";

export class FulfillmentTransitionConflictError extends Error {
  constructor() {
    super("This order's progress changed or payment is not confirmed. Refresh the orders list.");
    this.name = "FulfillmentTransitionConflictError";
  }
}

export class FulfillmentAccessError extends Error {
  constructor() {
    super("Please sign in as staff again.");
    this.name = "FulfillmentAccessError";
  }
}

export class FulfillmentUpdateError extends Error {
  constructor() {
    super("Could not update order progress. Please try again.");
    this.name = "FulfillmentUpdateError";
  }
}

export async function advanceOrderFulfillment(
  client: SupabaseClient,
  orderId: number,
  nextStatus: FulfillmentStatus,
): Promise<FulfillmentStatus> {
  const { data, error } = await client.rpc("advance_order_fulfillment", {
    p_order_id: orderId,
    p_next_status: nextStatus,
  });

  if (error) {
    if (
      error.message === "Fulfillment status changed" ||
      error.message === "Order payment is not verified" ||
      error.message === "Order not found"
    ) {
      throw new FulfillmentTransitionConflictError();
    }
    if (error.message === "Not allowed") throw new FulfillmentAccessError();
    throw new FulfillmentUpdateError();
  }
  if (!isFulfillmentStatus(data)) throw new FulfillmentUpdateError();
  return data;
}
