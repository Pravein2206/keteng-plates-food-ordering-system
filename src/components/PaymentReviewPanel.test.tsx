import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PaymentReviewPanel, type PaymentReviewOrder } from "./PaymentReviewPanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const base: PaymentReviewOrder = {
  id: 7,
  reference: "KP-TEST-2345-ABCD",
  totalSen: 2500,
  phoneNumber: "+60123456789",
  paymentStatus: "pending_review",
  fulfillmentStatus: "not_started",
  paymentReference: "BANK1234",
  rejectionReason: null,
  rejectionNote: null,
  customerMessagedAt: null,
};

let fetchMock: ReturnType<typeof vi.fn>;
let openMock: ReturnType<typeof vi.fn>;
let fakeTab: { close: ReturnType<typeof vi.fn>; opener: unknown; location: { href: string } };

beforeEach(() => {
  refresh.mockClear();
  fetchMock = vi.fn().mockResolvedValue(Response.json({ paymentStatus: "verified" }));
  vi.stubGlobal("fetch", fetchMock);
  fakeTab = { close: vi.fn(), opener: window, location: { href: "" } };
  openMock = vi.fn().mockReturnValue(fakeTab);
  vi.stubGlobal("open", openMock);
});
afterEach(() => vi.unstubAllGlobals());

const sentBodies = () => fetchMock.mock.calls.map((call) => JSON.parse(call[1].body));

async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

describe("PaymentReviewPanel", () => {
  test("an order without a receipt can only be rejected, and has no receipt link", () => {
    render(<PaymentReviewPanel order={{ ...base, paymentStatus: "awaiting_receipt", paymentReference: null }} />);
    expect(screen.getByText("Awaiting receipt")).toBeDefined();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Reject"]);
    expect(screen.queryByRole("link", { name: "View receipt" })).toBeNull();
  });

  test("shows the receipt link and payment reference for review", () => {
    render(<PaymentReviewPanel order={base} />);
    // Only for screen readers: the visible pill looked like a button that did nothing.
    expect(screen.getByText("Needs review").closest(".sr-only")).not.toBeNull();
    expect(screen.getByRole("link", { name: "View receipt" }).getAttribute("href")).toBe(
      "/api/staff/orders/7/receipt",
    );
    expect(screen.getByText("BANK1234")).toBeDefined();
    expect(screen.getByRole("button", { name: "Reject" })).toBeDefined();
  });

  test("keeps the sequential order reference separate from the bank reference and internal ID", async () => {
    render(<PaymentReviewPanel order={{ ...base, reference: "0001" }} />);
    expect(screen.getByRole("region", { name: "Payment for 0001" })).toBeDefined();
    expect(screen.getByText("BANK1234")).toBeDefined();
    await click("Verify payment");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/staff/orders/7/payment-review");
  });

  test("Verify sends the verify action and refreshes the queue", async () => {
    render(<PaymentReviewPanel order={base} />);
    await click("Verify payment");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/staff/orders/7/payment-review");
    expect(sentBodies()).toEqual([{ action: "verify" }]);
    expect(refresh).toHaveBeenCalled();
  });

  test("Reject needs a reason, and Other needs typed text", async () => {
    render(<PaymentReviewPanel order={base} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await click("Reject and message customer");
    expect(screen.getByRole("alert").textContent).toMatch(/Choose a reason/);

    fireEvent.click(screen.getByRole("radio", { name: "Other" }));
    await click("Reject and message customer");
    expect(screen.getByRole("alert").textContent).toMatch(/Type the reason/);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(openMock).not.toHaveBeenCalled();
  });

  test("Reject and message customer saves the rejection, then opens WhatsApp and records it", async () => {
    render(<PaymentReviewPanel order={base} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("radio", { name: "Wrong amount" }));
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: " paid RM20 " } });
    await click("Reject and message customer");

    expect(sentBodies()).toEqual([
      { action: "reject", reason: "wrong_amount", note: "paid RM20" },
      { action: "mark_messaged" },
    ]);
    const link = new URL(fakeTab.location.href);
    expect(link.origin + link.pathname).toBe("https://wa.me/60123456789");
    expect(link.searchParams.get("text")).toContain("KP-TEST-2345-ABCD (RM25.00)");
    expect(link.searchParams.get("text")).toContain("Wrong amount");
    expect(link.searchParams.get("text")).not.toContain("paid RM20");
    expect(fakeTab.opener).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });

  test("closes the WhatsApp tab and does not record a message when the rejection fails", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "Could not save the payment review." }, { status: 503 }));
    render(<PaymentReviewPanel order={base} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("radio", { name: "Payment not received" }));
    await click("Reject and message customer");

    expect(fakeTab.close).toHaveBeenCalled();
    expect(fakeTab.location.href).toBe("");
    expect(sentBodies()).toEqual([{ action: "reject", reason: "payment_not_received", note: null }]);
    expect(screen.getByRole("alert").textContent).toBe("Could not save the payment review.");
  });

  test("a rejected order not yet messaged shows the green WhatsApp button", async () => {
    render(
      <PaymentReviewPanel order={{ ...base, paymentStatus: "rejected", rejectionReason: "payment_not_received" }} />,
    );
    expect(screen.getByText("Customer not messaged yet.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Verify payment" })).toBeNull();

    await click("Message customer on WhatsApp");
    const [link, target] = openMock.mock.calls[0];
    expect(target).toBe("_blank");
    expect(new URL(link).searchParams.get("text")).toContain("Payment not received");
    expect(sentBodies()).toEqual([{ action: "mark_messaged" }]);
  });

  test("a messaged rejection shows when, with a plain Message again button and Undo", async () => {
    render(
      <PaymentReviewPanel
        order={{
          ...base,
          paymentStatus: "rejected",
          rejectionReason: "wrong_amount",
          customerMessagedAt: "2026-12-05T06:51:00.000Z",
        }}
      />,
    );
    expect(screen.getByText(/✓ Customer messaged on WhatsApp · .*2:51/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Message customer on WhatsApp" })).toBeNull();
    expect(screen.getByRole("button", { name: "Message again" })).toBeDefined();

    await click(/Undo/);
    expect(sentBodies()).toEqual([{ action: "undo" }]);
  });

  test("a verified order can be undone but has no WhatsApp button", () => {
    render(<PaymentReviewPanel order={{ ...base, paymentStatus: "verified" }} />);
    expect(screen.getByRole("button", { name: /Undo/ })).toBeDefined();
    expect(screen.queryByRole("button", { name: /WhatsApp|Message again/ })).toBeNull();
  });

  test.each(["preparing", "ready_for_delivery", "out_for_delivery", "received_by_customer", "delivering", "delivered"] as const)(
    "blocks payment undo once the stored fulfillment state is %s",
    (fulfillmentStatus) => {
      render(<PaymentReviewPanel order={{ ...base, paymentStatus: "verified", fulfillmentStatus }} />);
      expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
    },
  );

  test("without a usable phone number, rejecting does not open WhatsApp", async () => {
    render(<PaymentReviewPanel order={{ ...base, phoneNumber: "unknown" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("radio", { name: "Wrong amount" }));
    expect(screen.queryByRole("button", { name: "Reject without message" })).toBeNull();
    await click("Reject");
    expect(openMock).not.toHaveBeenCalled();
    expect(sentBodies()).toEqual([{ action: "reject", reason: "wrong_amount", note: null }]);
  });

  test("shows the server error and refreshes when someone else changed the payment", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "This payment was changed by someone else." }, { status: 409 }),
    );
    render(<PaymentReviewPanel order={base} />);
    await click("Verify payment");
    expect(screen.getByRole("alert").textContent).toBe("This payment was changed by someone else.");
    expect(refresh).toHaveBeenCalled();
  });
  describe("orders still awaiting a receipt", () => {
    const unpaid: PaymentReviewOrder = { ...base, paymentStatus: "awaiting_receipt", paymentReference: null };

    test("can be rejected with no-receipt reasons only, and the customer is told the order is cancelled", async () => {
      render(<PaymentReviewPanel order={unpaid} />);
      expect(screen.queryByRole("button", { name: "Verify payment" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Reject" }));

      expect(screen.getByText("Why are you rejecting this order?")).toBeDefined();
      expect(screen.queryByRole("radio", { name: "Wrong amount" })).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: "No payment received in time" }));
      await click("Reject and message customer");

      expect(sentBodies()).toEqual([
        { action: "reject", reason: "not_paid_in_time", note: null },
        { action: "mark_messaged" },
      ]);
      const text = new URL(fakeTab.location.href).searchParams.get("text") ?? "";
      expect(text).toContain("Your order has been cancelled: No payment received in time.");
      expect(text).not.toContain("receipt");
    });

    test("Reject without message saves the rejection and opens no WhatsApp", async () => {
      render(<PaymentReviewPanel order={unpaid} />);
      fireEvent.click(screen.getByRole("button", { name: "Reject" }));
      fireEvent.click(screen.getByRole("radio", { name: "Delivery time has passed" }));
      await click("Reject without message");

      expect(sentBodies()).toEqual([{ action: "reject", reason: "delivery_time_passed", note: null }]);
      expect(openMock).not.toHaveBeenCalled();
    });

    test("a rejected unpaid order undoes back to Awaiting receipt", () => {
      render(
        <PaymentReviewPanel
          order={{ ...unpaid, paymentStatus: "rejected", rejectionReason: "customer_cancelled" }}
        />,
      );
      expect(screen.getByText(/Rejected: Customer asked to cancel/)).toBeDefined();
      expect(screen.getByRole("button", { name: "Undo (back to Awaiting receipt)" })).toBeDefined();
      expect(screen.queryByRole("link", { name: "View receipt" })).toBeNull();
    });
  });
});
