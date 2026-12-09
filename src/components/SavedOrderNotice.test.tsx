import { beforeEach, describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { saveOrder, type SavedOrder } from "@/lib/pending-order";
import { SavedOrderNotice } from "./SavedOrderNotice";

const order: SavedOrder = {
  reference: "KP-TEST-2345-ABCD",
  totalSen: 1700,
  batchLabel: "Lunch 1",
  items: [{ name: "Test Rice", quantity: 1, lineTotalSen: 1500 }],
  placedAt: Date.now(),
  paymentStatus: "awaiting_receipt",
  paymentReference: null,
  customerAccessToken: "c".repeat(64),
  rejectionReason: null,
  rejectionNote: null,
};

beforeEach(() => {
  localStorage.clear();
});

describe("SavedOrderNotice", () => {
  test("keeps the receipt shortcut for an order awaiting a receipt", () => {
    saveOrder(localStorage, order);
    render(<SavedOrderNotice />);
    expect(screen.getByRole("status").textContent).toMatch(/saved on this phone.*check payment status or upload a receipt/);
    expect(screen.getByRole("link", { name: "Upload receipt" }).getAttribute("href")).toBe("/payment");
  });

  test("offers tracking for the latest order after receipt upload", () => {
    saveOrder(localStorage, { ...order, paymentStatus: "pending_review" });
    render(<SavedOrderNotice />);
    expect(screen.getByText(/Check its latest progress/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Track order" }).getAttribute("href")).toBe("/payment");
  });

  test("does not render a notice when there is no saved order", () => {
    render(<SavedOrderNotice />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
