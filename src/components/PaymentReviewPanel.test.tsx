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
  paymentReference: "BANK1234",
  rejectionReason: null,
  rejectionNote: null,
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  refresh.mockClear();
  fetchMock = vi.fn().mockResolvedValue(Response.json({ paymentStatus: "verified" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

describe("PaymentReviewPanel", () => {
  test("an order without a receipt has no review buttons", () => {
    render(<PaymentReviewPanel order={{ ...base, paymentStatus: "awaiting_receipt", paymentReference: null }} />);
    expect(screen.getByText("Awaiting receipt")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", { name: "View receipt" })).toBeNull();
  });

  test("shows the receipt link and payment reference for review", () => {
    render(<PaymentReviewPanel order={base} />);
    expect(screen.getByText("Needs review")).toBeDefined();
    expect(screen.getByRole("link", { name: "View receipt" }).getAttribute("href")).toBe(
      "/api/staff/orders/7/receipt",
    );
    expect(screen.getByText("BANK1234")).toBeDefined();
  });

  test("Verify sends the verify action and refreshes the queue", async () => {
    render(<PaymentReviewPanel order={base} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Verify payment" }));
    });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/staff/orders/7/payment-review");
    expect(sentBody()).toEqual({ action: "verify" });
    expect(refresh).toHaveBeenCalled();
  });

  test("Reject needs a reason, and Other needs typed text", async () => {
    render(<PaymentReviewPanel order={base} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject…" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reject payment" }));
    });
    expect(screen.getByRole("alert").textContent).toMatch(/Choose a reason/);

    fireEvent.click(screen.getByRole("radio", { name: "Other" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reject payment" }));
    });
    expect(screen.getByRole("alert").textContent).toMatch(/Type the reason/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("Reject sends the chosen reason and optional note", async () => {
    render(<PaymentReviewPanel order={base} />);
    fireEvent.click(screen.getByRole("button", { name: "Reject…" }));
    fireEvent.click(screen.getByRole("radio", { name: "Wrong amount" }));
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: " paid RM20 " } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reject payment" }));
    });
    expect(sentBody()).toEqual({ action: "reject", reason: "wrong_amount", note: "paid RM20" });
  });

  test("a rejected order offers WhatsApp with the reason, and Undo", async () => {
    render(
      <PaymentReviewPanel order={{ ...base, paymentStatus: "rejected", rejectionReason: "payment_not_received" }} />,
    );
    const link = new URL(
      screen.getByRole("link", { name: "Message customer on WhatsApp" }).getAttribute("href")!,
    );
    expect(link.pathname).toBe("/60123456789");
    expect(link.searchParams.get("text")).toContain("KP-TEST-2345-ABCD (RM25.00)");
    expect(link.searchParams.get("text")).toContain("Payment not received");
    expect(screen.queryByRole("button", { name: "Verify payment" })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    });
    expect(sentBody()).toEqual({ action: "undo" });
  });

  test("a verified order can be undone but has no WhatsApp button", () => {
    render(<PaymentReviewPanel order={{ ...base, paymentStatus: "verified" }} />);
    expect(screen.getByRole("button", { name: /Undo/ })).toBeDefined();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
  });

  test("shows the server error and refreshes when someone else changed the payment", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "This payment was changed by someone else." }, { status: 409 }),
    );
    render(<PaymentReviewPanel order={base} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Verify payment" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("This payment was changed by someone else.");
    expect(refresh).toHaveBeenCalled();
  });
});
