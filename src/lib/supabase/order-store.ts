import type { SupabaseClient } from "@supabase/supabase-js";
import {
  OrderIdempotencyConflictError,
  OrderItemUnavailableError,
  OrderPersistenceError,
  OrderPriceChangedError,
  OrderSubmissionValidationError,
  type OrderStore,
} from "@/lib/order-submission";

// `expectedTotalSen` is the total the customer saw. The database refuses the order when
// a price changed since then, so nobody is charged a total they did not see.
export function createSupabaseOrderStore(client: SupabaseClient, expectedTotalSen?: number): OrderStore {
  return {
    async submit(idempotencyKey, customerAccessToken, order) {
      const params = {
        p_idempotency_key: idempotencyKey,
        p_customer_access_token: customerAccessToken,
        p_items: order.items.map(({ itemId, quantity }) => ({
          item_id: itemId,
          quantity,
        })),
        p_delivery: {
          fullName: order.delivery.fullName,
          phoneNumber: order.delivery.phoneNumber,
          address: order.delivery.address,
          deliveryBatchId: order.delivery.deliveryBatchId,
        },
      };
      let response =
        expectedTotalSen === undefined
          ? await client.rpc("submit_order_with_customer_access_token", params)
          : await client.rpc("submit_order_with_expected_total", { ...params, p_expected_total_sen: expectedTotalSen });
      if (response.error?.code === "PGRST202" && expectedTotalSen !== undefined) {
        // Migration 0011 is not applied yet. Staff cannot edit prices without it either.
        response = await client.rpc("submit_order_with_customer_access_token", params);
      }
      const { data, error } = response;

      if (error) {
        if (error.message === "Delivery batch has closed") {
          throw new OrderSubmissionValidationError(
            "This delivery batch has closed. Choose another available batch.",
          );
        }
        if (error.message === "Delivery batch is not available") {
          throw new OrderSubmissionValidationError(
            "This delivery batch is unavailable. Choose another available batch.",
          );
        }
        if (error.message === "An order item is missing or unavailable") {
          throw new OrderItemUnavailableError();
        }
        if (error.message === "Order total changed") throw new OrderPriceChangedError();
        throw new OrderPersistenceError();
      }

      const row = Array.isArray(data) ? data[0] : null;
      if (!row || typeof row !== "object") throw new OrderPersistenceError();
      const result = row as {
        outcome?: unknown;
        order_reference?: unknown;
        total_sen?: unknown;
      };

      if (result.outcome === "conflict") throw new OrderIdempotencyConflictError();
      if (
        (result.outcome !== "created" && result.outcome !== "duplicate") ||
        typeof result.order_reference !== "string" ||
        typeof result.total_sen !== "number"
      ) {
        throw new OrderPersistenceError();
      }

      return {
        reference: result.order_reference,
        totalSen: result.total_sen,
        duplicate: result.outcome === "duplicate",
      };
    },
  };
}
