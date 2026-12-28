import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isPaymentStatus,
  REJECTION_REASONS,
  type RejectionReason,
} from "@/lib/payment-receipt";
import { isCustomerAccessToken } from "@/lib/customer-access";
import { isOrderReference } from "@/lib/order-reference";
import type { SavedOrder } from "@/lib/pending-order";

export type CustomerPaymentStatus = Pick<
  SavedOrder,
  "paymentStatus" | "rejectionReason" | "rejectionNote"
> & { canUploadReceipt: boolean };

export class CustomerPaymentStatusError extends Error {
  constructor() {
    super("Could not refresh this order's payment status.");
    this.name = "CustomerPaymentStatusError";
  }
}

function isRejectionReason(value: unknown): value is RejectionReason {
  return typeof value === "string" && (REJECTION_REASONS as readonly string[]).includes(value);
}

export async function getCustomerPaymentStatus(
  client: SupabaseClient,
  orderReference: string,
  customerAccessToken: string,
): Promise<CustomerPaymentStatus | null> {
  if (!isOrderReference(orderReference) || !isCustomerAccessToken(customerAccessToken)) {
    throw new CustomerPaymentStatusError();
  }

  const { data, error } = await client.rpc("get_customer_payment_status", {
    p_order_reference: orderReference,
    p_customer_access_token: customerAccessToken,
  });
  if (error) throw new CustomerPaymentStatusError();

  const rows: unknown = data;
  const row =
    Array.isArray(rows) && rows.length === 1 && typeof rows[0] === "object" && rows[0] !== null
      ? (rows[0] as Record<string, unknown>)
      : null;
  if (!row) return null;

  if (
    !isPaymentStatus(row.payment_status) ||
    (row.rejection_reason !== null && !isRejectionReason(row.rejection_reason)) ||
    (row.rejection_note !== null && typeof row.rejection_note !== "string") ||
    typeof row.can_upload_receipt !== "boolean"
  ) {
    throw new CustomerPaymentStatusError();
  }

  return {
    paymentStatus: row.payment_status,
    rejectionReason: row.rejection_reason,
    rejectionNote: row.rejection_note,
    canUploadReceipt: row.can_upload_receipt,
  };
}
