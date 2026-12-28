import type { PaymentStatus } from "./payment-receipt";

export const FULFILLMENT_STATUSES = [
  "not_started",
  "preparing",
  "ready_for_delivery",
  "out_for_delivery",
  "received_by_customer",
  "delivering",
  "delivered",
] as const;

export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];
export type DeliveryUpdate = "delivering" | "delivered";

// Historical rows retain their original status. Only the displayed progress is normalized.
const DELIVERY_STAGE: Record<FulfillmentStatus, "awaiting_dispatch" | DeliveryUpdate> = {
  not_started: "awaiting_dispatch",
  preparing: "awaiting_dispatch",
  ready_for_delivery: "awaiting_dispatch",
  out_for_delivery: "delivering",
  received_by_customer: "delivered",
  delivering: "delivering",
  delivered: "delivered",
};

const DELIVERY_LABELS = {
  awaiting_dispatch: "Awaiting dispatch",
  delivering: "Delivering",
  delivered: "Delivered",
};

export const CUSTOMER_PROGRESS_STAGES = [
  { id: "waiting_for_payment", label: "Waiting for Payment" },
  { id: "payment_confirmed", label: "Payment Confirmed" },
  { id: "delivering", label: DELIVERY_LABELS.delivering },
  { id: "delivered", label: DELIVERY_LABELS.delivered },
] as const;

export type CustomerProgressStage = (typeof CUSTOMER_PROGRESS_STAGES)[number]["id"];

const PAYMENT_TRACKING_LABELS: Record<PaymentStatus, string> = {
  awaiting_receipt: "Waiting for Receipt",
  pending_review: "Payment Under Review",
  verified: "Payment Confirmed",
  rejected: "Payment Rejected",
};

export function isFulfillmentStatus(value: unknown): value is FulfillmentStatus {
  return typeof value === "string" && (FULFILLMENT_STATUSES as readonly string[]).includes(value);
}

export function isDeliveryUpdate(value: unknown): value is DeliveryUpdate {
  return value === "delivering" || value === "delivered";
}

export function getPaymentTrackingLabel(status: PaymentStatus): string {
  return PAYMENT_TRACKING_LABELS[status];
}

export function getFulfillmentStatusLabel(status: FulfillmentStatus): string {
  return DELIVERY_LABELS[DELIVERY_STAGE[status]];
}

export function getNextFulfillmentStatus(status: FulfillmentStatus): DeliveryUpdate | null {
  switch (DELIVERY_STAGE[status]) {
    case "awaiting_dispatch":
      return "delivering";
    case "delivering":
      return "delivered";
    case "delivered":
      return null;
  }
}

export function getCustomerProgressStage(
  paymentStatus: PaymentStatus,
  fulfillmentStatus: FulfillmentStatus,
): CustomerProgressStage {
  if (paymentStatus !== "verified") return "waiting_for_payment";
  const stage = DELIVERY_STAGE[fulfillmentStatus];
  return stage === "awaiting_dispatch" ? "payment_confirmed" : stage;
}
