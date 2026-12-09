import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { OrderFulfillmentPanel } from "./OrderFulfillmentPanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ fulfillmentStatus: "preparing" })));
});
afterEach(() => vi.unstubAllGlobals());

describe("OrderFulfillmentPanel", () => {
  test("does not offer a transition before payment is verified", () => {
    render(
      <OrderFulfillmentPanel
        orderId={9}
        paymentStatus="pending_review"
        fulfillmentStatus="not_started"
      />,
    );
    expect(screen.getByText("Fulfillment can start after payment is confirmed.")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test.each([
    ["not_started", "Start preparation", "preparing"],
    ["preparing", "Mark Ready for Delivery", "ready_for_delivery"],
    ["ready_for_delivery", "Mark Out for Delivery", "out_for_delivery"],
    ["out_for_delivery", "Mark Received by Customer", "received_by_customer"],
  ] as const)("offers only the next action from %s", async (current, action, next) => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(Response.json({ fulfillmentStatus: next }));
    render(
      <OrderFulfillmentPanel orderId={9} paymentStatus="verified" fulfillmentStatus={current} />,
    );

    expect(screen.getByRole("button", { name: action })).toBeDefined();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: action }));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/staff/orders/9/fulfillment",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ nextStatus: next }),
      }),
    );
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("shows no transition after the customer received the order", () => {
    render(
      <OrderFulfillmentPanel
        orderId={9}
        paymentStatus="verified"
        fulfillmentStatus="received_by_customer"
      />,
    );
    expect(screen.getByText("Received by Customer")).toBeDefined();
    expect(screen.getByText("The order has been marked as received.")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
