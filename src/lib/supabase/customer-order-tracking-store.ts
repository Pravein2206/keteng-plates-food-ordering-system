import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isPaymentStatus,
  REJECTION_REASONS,
  type PaymentStatus,
  type RejectionReason,
} from "@/lib/payment-receipt";
import { isCustomerAccessToken } from "@/lib/customer-access";
import { isOrderReference } from "@/lib/order-reference";
import { isFulfillmentStatus, type FulfillmentStatus } from "@/lib/order-tracking";
import { getCustomerPaymentStatus } from "@/lib/supabase/customer-payment-store";

export type CustomerOrderTracking = {
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus | null;
  rejectionReason: RejectionReason | null;
  rejectionNote: string | null;
  canUploadReceipt: boolean;
};

export class CustomerOrderTrackingError extends Error {
  constructor() {
    super("Could not refresh this order's tracking status.");
    this.name = "CustomerOrderTrackingError";
  }
}

function isRejectionReason(value: unknown): value is RejectionReason {
  return typeof value === "string" && (REJECTION_REASONS as readonly string[]).includes(value);
}

export async function getCustomerOrderTracking(
  client: SupabaseClient,
  orderReference: string,
  customerAccessToken: string,
): Promise<CustomerOrderTracking | null> {
  if (!isOrderReference(orderReference) || !isCustomerAccessToken(customerAccessToken)) {
    throw new CustomerOrderTrackingError();
  }

  const { data, error } = await client.rpc("get_customer_order_tracking", {
    p_order_reference: orderReference,
    p_customer_access_token: customerAccessToken,
  });
  if (error?.code === "PGRST202") {
    // Migration 0008 still supports token-protected payment and receipt upload.
    const payment = await getCustomerPaymentStatus(client, orderReference, customerAccessToken);
    return payment && { ...payment, fulfillmentStatus: null };
  }
  if (error) throw new CustomerOrderTrackingError();

  const rows: unknown = data;
  const row =
    Array.isArray(rows) && rows.length === 1 && typeof rows[0] === "object" && rows[0] !== null
      ? (rows[0] as Record<string, unknown>)
      : null;
  if (!row) return null;

  if (
    !isPaymentStatus(row.payment_status) ||
    !isFulfillmentStatus(row.fulfillment_status) ||
    (row.rejection_reason !== null && !isRejectionReason(row.rejection_reason)) ||
    (row.rejection_note !== null && typeof row.rejection_note !== "string") ||
    typeof row.can_upload_receipt !== "boolean"
  ) {
    throw new CustomerOrderTrackingError();
  }

  return {
    paymentStatus: row.payment_status,
    fulfillmentStatus: row.fulfillment_status,
    rejectionReason: row.rejection_reason,
    rejectionNote: row.rejection_note,
    canUploadReceipt: row.can_upload_receipt,
  };
}
