import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { OrderFulfillmentPanel } from "./OrderFulfillmentPanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ fulfillmentStatus: "delivering" })));
});
afterEach(() => vi.unstubAllGlobals());

describe("OrderFulfillmentPanel", () => {
  test.each(["awaiting_receipt", "pending_review", "rejected"] as const)("blocks dispatch for %s", (paymentStatus) => {
    render(
      <OrderFulfillmentPanel
        orderId={9}
        paymentStatus={paymentStatus}
        fulfillmentStatus="not_started"
      />,
    );
    expect(screen.getByText("Awaiting payment confirmation")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test.each([
    ["not_started", "Mark Delivering", "delivering"],
    ["preparing", "Mark Delivering", "delivering"],
    ["ready_for_delivery", "Mark Delivering", "delivering"],
    ["out_for_delivery", "Mark Delivered", "delivered"],
    ["delivering", "Mark Delivered", "delivered"],
  ] as const)("offers only the next action from %s", async (current, action, next) => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(Response.json({ fulfillmentStatus: next }));
    render(
      <OrderFulfillmentPanel orderId={9} paymentStatus="verified" fulfillmentStatus={current} />,
    );

    expect(screen.getByRole("status").textContent).toBe(next === "delivering" ? "Awaiting dispatch" : "Delivering");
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

  test.each(["delivered", "received_by_customer"] as const)("has no further action for %s", (fulfillmentStatus) => {
    render(<OrderFulfillmentPanel orderId={9} paymentStatus="verified" fulfillmentStatus={fulfillmentStatus} />);
    expect(screen.getByText("Delivered")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("blocks duplicate clicks and refreshes once after a stale update without replaying it", async () => {
    const fetchMock = vi.mocked(fetch);
    const { rerender } = render(
      <OrderFulfillmentPanel orderId={9} paymentStatus="verified" fulfillmentStatus="not_started" />,
    );
    const button = screen.getByRole("button", { name: "Mark Delivering" });
    const pending = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(pending.promise);
    fireEvent.click(button);
    expect(button.hasAttribute("disabled")).toBe(true);
    fireEvent.click(button);
    await act(async () => {
      pending.resolve(Response.json({ error: "Progress changed" }, { status: 409 }));
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert").textContent).toBe("Progress changed");

    rerender(<OrderFulfillmentPanel orderId={9} paymentStatus="verified" fulfillmentStatus="delivering" />);
    expect(screen.getByRole("button", { name: "Mark Delivered" })).toBeDefined();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test("allows a retry after a network failure", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    render(<OrderFulfillmentPanel orderId={9} paymentStatus="verified" fulfillmentStatus="delivering" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark Delivered" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("Check your connection");
    expect(screen.getByRole("button", { name: "Mark Delivered" }).hasAttribute("disabled")).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });
});
