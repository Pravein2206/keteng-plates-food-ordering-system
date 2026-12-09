// Staff-only database actions for payment review (US05).
// The database functions check the staff role again, so these are safe even if
// a route forgets a check. Staff never get direct UPDATE rights on orders.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPaymentStatus, type PaymentStatus, type ReviewRequest } from "@/lib/payment-receipt";
import { RECEIPT_BUCKET } from "./receipt-store";

// A receipt link works for 5 minutes, so a copied link soon stops working.
export const RECEIPT_LINK_SECONDS = 5 * 60;

export class PaymentReviewConflictError extends Error {
  constructor() {
    super("This payment was changed by someone else. The queue has been refreshed.");
    this.name = "PaymentReviewConflictError";
  }
}

export class PaymentReviewError extends Error {
  constructor() {
    super("Could not save the payment review. Please try again.");
    this.name = "PaymentReviewError";
  }
}

function throwReviewError(error: { message: string }): never {
  if (
    error.message === "Payment status changed" ||
    error.message === "Order not found" ||
    error.message === "Payment status cannot be undone after preparation starts"
  ) {
    throw new PaymentReviewConflictError();
  }
  throw new PaymentReviewError();
}

export async function reviewPayment(
  client: SupabaseClient,
  orderId: number,
  request: ReviewRequest,
): Promise<PaymentStatus> {
  if (request.action === "mark_messaged") {
    const { error } = await client.rpc("mark_customer_messaged", { p_order_id: orderId });
    if (error) throwReviewError(error);
    return "rejected";
  }

  const { data, error } = await client.rpc("review_payment", {
    p_order_id: orderId,
    p_action: request.action,
    p_reason: request.action === "reject" ? request.reason : null,
    p_note: request.action === "reject" ? request.note : null,
  });
  if (error) throwReviewError(error);
  if (!isPaymentStatus(data)) throw new PaymentReviewError();
  return data;
}

// Returns a short-lived private link to the order's receipt, or null if it has none.
export async function createReceiptLink(client: SupabaseClient, orderId: number): Promise<string | null> {
  const { data: order, error } = await client
    .from("orders")
    .select("receipt_path")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error("Could not load the receipt.");
  if (!order?.receipt_path) return null;

  const { data, error: linkError } = await client.storage
    .from(RECEIPT_BUCKET)
    .createSignedUrl(order.receipt_path, RECEIPT_LINK_SECONDS);
  if (linkError || !data?.signedUrl) throw new Error("Could not load the receipt.");
  return data.signedUrl;
}
