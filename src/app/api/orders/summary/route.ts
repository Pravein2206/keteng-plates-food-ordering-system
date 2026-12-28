// POST /api/orders/summary   Body: { reference, customerAccessToken }
// Returns the customer's order summary PDF. It is a POST so the secret token
// never appears in a web address, browser history or server log.
import { isCustomerAccessToken } from "@/lib/customer-access";
import { isOrderReference } from "@/lib/order-reference";
import { orderSummaryPdfResponse } from "@/lib/order-summary-pdf";
import { getCustomerOrderSummary } from "@/lib/supabase/order-summary-store";
import { createClient } from "@/lib/supabase/server";

const failure = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const { reference, customerAccessToken } = (body ?? {}) as Record<string, unknown>;
  if (
    typeof reference !== "string" ||
    reference.length === 0 ||
    reference.length > 64 ||
    !isCustomerAccessToken(customerAccessToken)
  ) {
    return failure("Invalid order PDF request.", 400);
  }

  try {
    const order = isOrderReference(reference)
      ? await getCustomerOrderSummary(await createClient(), reference, customerAccessToken)
      : null;
    // Same answer for a wrong reference and a wrong token, so neither can be guessed.
    if (!order) return failure("We could not confirm access to this order on this phone.", 404);
    return await orderSummaryPdfResponse(order);
  } catch {
    return failure("Could not prepare the order PDF. Please try again.", 503);
  }
}
