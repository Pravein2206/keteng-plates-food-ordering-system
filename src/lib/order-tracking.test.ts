import { describe, expect, test } from "vitest";
import {
  CUSTOMER_PROGRESS_STAGES,
  getCustomerProgressStage,
  getNextFulfillmentStatus,
  getPaymentTrackingLabel,
} from "./order-tracking";

describe("customer order progress", () => {
  test.each([
    ["awaiting_receipt", "not_started", "waiting_for_payment"],
    ["pending_review", "not_started", "waiting_for_payment"],
    ["rejected", "not_started", "waiting_for_payment"],
    ["verified", "not_started", "payment_confirmed"],
    ["verified", "preparing", "preparing"],
    ["verified", "ready_for_delivery", "ready_for_delivery"],
    ["verified", "out_for_delivery", "out_for_delivery"],
    ["verified", "received_by_customer", "received_by_customer"],
  ] as const)("maps %s/%s to %s", (paymentStatus, fulfillmentStatus, expectedStage) => {
    expect(getCustomerProgressStage(paymentStatus, fulfillmentStatus)).toBe(expectedStage);
  });

  test("provides all six customer-facing milestone labels in order", () => {
    expect(CUSTOMER_PROGRESS_STAGES.map(({ label }) => label)).toEqual([
      "Waiting for Payment",
      "Payment Confirmed",
      "Preparing",
      "Ready for Delivery",
      "Out for Delivery",
      "Received by Customer",
    ]);
  });

  test("shows additional payment states without conflating them with fulfillment", () => {
    expect(getPaymentTrackingLabel("awaiting_receipt")).toBe("Waiting for Receipt");
    expect(getPaymentTrackingLabel("pending_review")).toBe("Payment Under Review");
    expect(getPaymentTrackingLabel("rejected")).toBe("Payment Rejected");
    expect(getPaymentTrackingLabel("verified")).toBe("Payment Confirmed");
  });
});

describe("next fulfillment transition", () => {
  test.each([
    ["not_started", "preparing"],
    ["preparing", "ready_for_delivery"],
    ["ready_for_delivery", "out_for_delivery"],
    ["out_for_delivery", "received_by_customer"],
  ] as const)("allows %s to advance only to %s", (current, next) => {
    expect(getNextFulfillmentStatus(current)).toBe(next);
  });

  test("does not allow a skipped stage or any transition after receipt", () => {
    expect(getNextFulfillmentStatus("not_started")).not.toBe("ready_for_delivery");
    expect(getNextFulfillmentStatus("received_by_customer")).toBeNull();
  });
});
