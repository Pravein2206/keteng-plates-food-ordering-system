import type { PaymentStatus } from "./payment-receipt";

export const FULFILLMENT_STATUSES = [
  "not_started",
  "preparing",
  "ready_for_delivery",
  "out_for_delivery",
  "received_by_customer",
] as const;

export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

export const FULFILLMENT_STATUS_LABELS: Record<FulfillmentStatus, string> = {
  not_started: "Not started",
  preparing: "Preparing",
  ready_for_delivery: "Ready for Delivery",
  out_for_delivery: "Out for Delivery",
  received_by_customer: "Received by Customer",
};

export const CUSTOMER_PROGRESS_STAGES = [
  { id: "waiting_for_payment", label: "Waiting for Payment" },
  { id: "payment_confirmed", label: "Payment Confirmed" },
  { id: "preparing", label: "Preparing" },
  { id: "ready_for_delivery", label: "Ready for Delivery" },
  { id: "out_for_delivery", label: "Out for Delivery" },
  { id: "received_by_customer", label: "Received by Customer" },
] as const;

export type CustomerProgressStage = (typeof CUSTOMER_PROGRESS_STAGES)[number]["id"];

const PAYMENT_TRACKING_LABELS: Record<PaymentStatus, string> = {
  awaiting_receipt: "Waiting for Receipt",
  pending_review: "Payment Under Review",
  verified: "Payment Confirmed",
  rejected: "Payment Rejected",
};

const NEXT_FULFILLMENT_STATUS: Partial<Record<FulfillmentStatus, FulfillmentStatus>> = {
  not_started: "preparing",
  preparing: "ready_for_delivery",
  ready_for_delivery: "out_for_delivery",
  out_for_delivery: "received_by_customer",
};

export function isFulfillmentStatus(value: unknown): value is FulfillmentStatus {
  return typeof value === "string" && (FULFILLMENT_STATUSES as readonly string[]).includes(value);
}

export function getPaymentTrackingLabel(status: PaymentStatus): string {
  return PAYMENT_TRACKING_LABELS[status];
}

export function getFulfillmentStatusLabel(status: FulfillmentStatus): string {
  return FULFILLMENT_STATUS_LABELS[status];
}

export function getNextFulfillmentStatus(status: FulfillmentStatus): FulfillmentStatus | null {
  return NEXT_FULFILLMENT_STATUS[status] ?? null;
}

export function getCustomerProgressStage(
  paymentStatus: PaymentStatus,
  fulfillmentStatus: FulfillmentStatus,
): CustomerProgressStage {
  if (paymentStatus !== "verified") return "waiting_for_payment";
  if (fulfillmentStatus === "not_started") return "payment_confirmed";
  return fulfillmentStatus;
}
