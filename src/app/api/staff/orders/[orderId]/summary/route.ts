// GET /api/staff/orders/:orderId/summary
// Returns the order summary PDF to signed-in staff.
import { orderSummaryPdfResponse } from "@/lib/order-summary-pdf";
import { isStaffUser, parseOrderId } from "@/lib/staff-orders";
import { getStaffOrderSummary } from "@/lib/supabase/order-summary-store";
import { createClient } from "@/lib/supabase/server";

const failure = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, ctx: RouteContext<"/api/staff/orders/[orderId]/summary">) {
  const orderId = parseOrderId((await ctx.params).orderId);
  if (orderId === null) return failure("Order not found.", 404);

  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error || !isStaffUser(data.user)) return failure("Please sign in as staff again.", 401);

    const order = await getStaffOrderSummary(client, orderId);
    if (!order) return failure("Order not found.", 404);
    return await orderSummaryPdfResponse(order);
  } catch {
    return failure("Could not prepare the order PDF. Please try again.", 503);
  }
}
