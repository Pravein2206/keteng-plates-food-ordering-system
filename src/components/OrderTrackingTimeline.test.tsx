import { describe, expect, test } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { OrderTrackingTimeline } from "./OrderTrackingTimeline";

describe("OrderTrackingTimeline", () => {
  test.each([
    ["awaiting_receipt", "not_started", "Waiting for Payment", "Waiting for Receipt"],
    ["pending_review", "not_started", "Waiting for Payment", "Payment Under Review"],
    ["rejected", "not_started", "Waiting for Payment", "Payment Rejected"],
    ["verified", "not_started", "Payment Confirmed", "Payment Confirmed"],
    ["verified", "preparing", "Preparing", "Payment Confirmed"],
    ["verified", "ready_for_delivery", "Ready for Delivery", "Payment Confirmed"],
    ["verified", "out_for_delivery", "Out for Delivery", "Payment Confirmed"],
    ["verified", "received_by_customer", "Received by Customer", "Payment Confirmed"],
  ] as const)("shows %s/%s as %s with payment detail %s", (paymentStatus, fulfillmentStatus, active, paymentLabel) => {
    render(
      <OrderTrackingTimeline paymentStatus={paymentStatus} fulfillmentStatus={fulfillmentStatus} />,
    );
    expect(screen.getByRole("list", { name: "Order progress stages" })).toBeDefined();
    expect(screen.getByText(`Payment status: ${paymentLabel}`)).toBeDefined();
    expect(screen.getByRole("listitem", { current: "step" }).textContent).toContain(active);
  });

  test("marks the final stage complete only after the customer receives the order", () => {
    const completionMessage = "Thanks for ordering from Keteng Plates. Enjoy your meal!";
    const { rerender } = render(
      <OrderTrackingTimeline paymentStatus="verified" fulfillmentStatus="out_for_delivery" />,
    );

    expect(screen.getByText("Current")).toBeDefined();
    expect(screen.queryByText("Completed")).toBeNull();
    expect(screen.queryByText(completionMessage)).toBeNull();

    rerender(<OrderTrackingTimeline paymentStatus="verified" fulfillmentStatus="received_by_customer" />);

    const finalStage = within(screen.getByRole("listitem", { current: "step" }));
    expect(finalStage.getByText("Received by Customer")).toBeDefined();
    expect(finalStage.getByText("✓").classList.contains("bg-[#1d5b45]")).toBe(true);
    expect(finalStage.getByText("Completed")).toBeDefined();
    expect(screen.queryByText("Current")).toBeNull();
    expect(screen.getByText(completionMessage)).toBeDefined();
  });
});
