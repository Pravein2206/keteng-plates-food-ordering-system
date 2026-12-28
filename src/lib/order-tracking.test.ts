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
    ["verified", "preparing", "payment_confirmed"],
    ["verified", "ready_for_delivery", "payment_confirmed"],
    ["verified", "out_for_delivery", "delivering"],
    ["verified", "received_by_customer", "delivered"],
    ["verified", "delivering", "delivering"],
    ["verified", "delivered", "delivered"],
  ] as const)("maps %s/%s to %s", (paymentStatus, fulfillmentStatus, expectedStage) => {
    expect(getCustomerProgressStage(paymentStatus, fulfillmentStatus)).toBe(expectedStage);
  });

  test("provides all four customer-facing milestone labels in order", () => {
    expect(CUSTOMER_PROGRESS_STAGES.map(({ label }) => label)).toEqual([
      "Waiting for Payment",
      "Payment Confirmed",
      "Delivering",
      "Delivered",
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
    ["not_started", "delivering"],
    ["preparing", "delivering"],
    ["ready_for_delivery", "delivering"],
    ["out_for_delivery", "delivered"],
    ["delivering", "delivered"],
  ] as const)("allows %s to advance only to %s", (current, next) => {
    expect(getNextFulfillmentStatus(current)).toBe(next);
  });

  test("does not allow a skipped stage or any transition after receipt", () => {
    expect(getNextFulfillmentStatus("delivered")).toBeNull();
    expect(getNextFulfillmentStatus("received_by_customer")).toBeNull();
  });
});
