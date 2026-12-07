import { describe, expect, test } from "vitest";
import { buildOrderSummaryLines } from "@/lib/order-summary-image";

describe("order summary picture", () => {
  const lines = buildOrderSummaryLines({
    reference: "KP-TEST-2345-ABCD",
    totalSen: 2500,
    batchLabel: "Lunch 1",
    items: [
      { name: "Test Rice", quantity: 1, lineTotalSen: 1500 },
      { name: "Test Drink", quantity: 2, lineTotalSen: 800 },
    ],
    placedAt: Date.UTC(2026, 11, 5, 4, 30),
    paymentStatus: "pending_review",
    paymentReference: "BANK1234",
    customerAccessToken: "a".repeat(64),
    rejectionReason: null,
    rejectionNote: null,
  }).map((line) => line.text);

  test("shows the reference, batch, items, total and payment reference", () => {
    expect(lines).toContain("KP-TEST-2345-ABCD");
    expect(lines).toContain("Delivery batch: Lunch 1");
    expect(lines).toContain("Test Rice × 1   RM15.00");
    expect(lines).toContain("Test Drink × 2   RM8.00");
    expect(lines).toContain("Total: RM25.00");
    expect(lines).toContain("Payment reference: BANK1234");
  });

  test("shows the time in Malaysia", () => {
    expect(lines.find((line) => line.startsWith("Placed:"))).toMatch(/12:30/);
  });
});
