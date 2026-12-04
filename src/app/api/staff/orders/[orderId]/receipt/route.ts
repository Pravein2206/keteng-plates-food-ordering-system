// GET /api/staff/orders/:orderId/receipt
// Sends staff to a private receipt link that expires after 5 minutes.
// A fresh link is made on every click, so an old staff page never shows a dead link.
import { isStaffUser, parseOrderId } from "@/lib/staff-orders";
import { createReceiptLink } from "@/lib/supabase/payment-review-store";
import { createClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store" };

export async function GET(_request: Request, ctx: RouteContext<"/api/staff/orders/[orderId]/receipt">) {
  const orderId = parseOrderId((await ctx.params).orderId);
  if (orderId === null) {
    return new Response("Receipt not found.", { status: 404, headers: noStore });
  }

  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error || !isStaffUser(data.user)) {
      return new Response("Please sign in as staff to view receipts.", { status: 401, headers: noStore });
    }

    const link = await createReceiptLink(client, orderId);
    if (!link) return new Response("This order has no receipt yet.", { status: 404, headers: noStore });
    return new Response(null, { status: 302, headers: { ...noStore, Location: link } });
  } catch {
    return new Response("Could not load the receipt. Please try again.", { status: 503, headers: noStore });
  }
}
