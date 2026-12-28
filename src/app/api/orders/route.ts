import { SupabaseConfigError } from "@/lib/supabase/env";
import { DeliveryBatchLoadError, getDeliveryBatches } from "@/lib/delivery-batch-store";
import { assertExpectedTotal } from "@/lib/checkout-price-check";
import { createSupabaseOrderStore } from "@/lib/supabase/order-store";
import {
  isIdempotencyKey,
  OrderIdempotencyConflictError,
  OrderItemUnavailableError,
  OrderPersistenceError,
  OrderPriceChangedError,
  OrderSubmissionValidationError,
  submitOrder,
} from "@/lib/order-submission";
import { isCustomerAccessToken } from "@/lib/customer-access";
import { createClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const idempotencyKey = request.headers.get("Idempotency-Key") ?? "";
  if (!isIdempotencyKey(idempotencyKey)) {
    return Response.json({ error: "A valid idempotency key is required." }, { status: 400, headers: noStore });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The order request must contain valid JSON." }, { status: 400, headers: noStore });
  }

  const requestBody = isRecord(body) ? body : null;
  const customerAccessToken = requestBody?.customerAccessToken;
  if (!isCustomerAccessToken(customerAccessToken)) {
    return Response.json({ error: "A valid customer access token is required." }, { status: 400, headers: noStore });
  }
  // The total the customer saw. Only compared with the real one, never saved.
  const expectedTotalSen = requestBody?.expectedTotalSen;
  if (expectedTotalSen !== undefined && !Number.isSafeInteger(expectedTotalSen)) {
    return Response.json({ error: "Your cart or delivery details are invalid." }, { status: 400, headers: noStore });
  }
  const orderBody = requestBody
    ? { items: requestBody.items, delivery: requestBody.delivery }
    : body;

  try {
    const client = await createClient();
    const now = new Date();
    const batches = await getDeliveryBatches(client);
    const store = createSupabaseOrderStore(client);
    const result = await submitOrder(
      orderBody,
      idempotencyKey,
      customerAccessToken,
      {
        async submit(key, token, order) {
          if (typeof expectedTotalSen === "number") {
            await assertExpectedTotal(client, order.items, expectedTotalSen);
          }
          return store.submit(key, token, order);
        },
      },
      now,
      batches,
    );
    return Response.json(result, { headers: noStore });
  } catch (error) {
    if (error instanceof OrderSubmissionValidationError) {
      return Response.json({ error: error.message }, { status: 400, headers: noStore });
    }
    if (error instanceof OrderPriceChangedError || error instanceof OrderItemUnavailableError) {
      return Response.json(
        { error: error.message, code: "menu_changed" },
        { status: 409, headers: noStore },
      );
    }
    if (error instanceof OrderIdempotencyConflictError) {
      return Response.json(
        { error: "This checkout key was already used with different order details." },
        { status: 409, headers: noStore },
      );
    }
    if (error instanceof SupabaseConfigError) {
      return Response.json(
        { error: "Order submission is unavailable because the database is not configured." },
        { status: 503, headers: noStore },
      );
    }
    if (error instanceof DeliveryBatchLoadError) {
      return Response.json(
        { error: "Order submission is unavailable because delivery batch settings could not be loaded." },
        { status: 503, headers: noStore },
      );
    }
    if (error instanceof OrderPersistenceError) {
      return Response.json(
        { error: "We could not confirm that your order was saved. Retry with the same checkout details." },
        { status: 503, headers: noStore },
      );
    }
    throw error;
  }
}
