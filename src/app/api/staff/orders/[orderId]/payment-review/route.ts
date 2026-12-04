// POST /api/staff/orders/:orderId/payment-review
// Body: { action: "verify" } | { action: "undo" } | { action: "reject", reason, note? }
import { checkReviewRequest } from "@/lib/payment-receipt";
import { isStaffUser, parseOrderId } from "@/lib/staff-orders";
import { SupabaseConfigError } from "@/lib/supabase/env";
import {
  PaymentReviewConflictError,
  PaymentReviewError,
  reviewPayment,
} from "@/lib/supabase/payment-review-store";
import { createClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request, ctx: RouteContext<"/api/staff/orders/[orderId]/payment-review">) {
  const orderId = parseOrderId((await ctx.params).orderId);
  if (orderId === null) {
    return Response.json({ error: "Order not found." }, { status: 404, headers: noStore });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid review request." }, { status: 400, headers: noStore });
  }
  const check = checkReviewRequest(body);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400, headers: noStore });
  }

  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error || !isStaffUser(data.user)) {
      return Response.json({ error: "Please sign in as staff again." }, { status: 401, headers: noStore });
    }

    const paymentStatus = await reviewPayment(client, orderId, check.request);
    return Response.json({ paymentStatus }, { headers: noStore });
  } catch (error) {
    if (error instanceof PaymentReviewConflictError) {
      return Response.json({ error: error.message }, { status: 409, headers: noStore });
    }
    if (error instanceof PaymentReviewError) {
      return Response.json({ error: error.message }, { status: 503, headers: noStore });
    }
    if (error instanceof SupabaseConfigError) {
      return Response.json(
        { error: "Payment review is unavailable because the database is not configured." },
        { status: 503, headers: noStore },
      );
    }
    throw error;
  }
}
