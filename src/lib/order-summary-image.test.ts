import { describe, expect, test } from "vitest";
import { buildOrderSummaryLines } from "@/lib/order-summary-image";

describe("order summary picture", () => {
  const order = {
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
  } satisfies Parameters<typeof buildOrderSummaryLines>[0];
  const lines = buildOrderSummaryLines(order).map((line) => line.text);

  test("shows the reference, batch, items, total and payment reference", () => {
    expect(lines).toContain("KP-TEST-2345-ABCD");
    expect(lines).toContain("Delivery batch: Lunch 1");
    expect(lines).toContain("Test Rice × 1   RM15.00");
    expect(lines).toContain("Test Drink × 2   RM8.00");
    expect(lines).toContain("Total: RM25.00");
    expect(lines).toContain("Payment reference: BANK1234");
  });

  test.each(["0001", "10000"])("prints %s separately from the bank reference", (reference) => {
    const summary = buildOrderSummaryLines({ ...order, reference });
    expect(summary).toContainEqual({ style: "reference", text: reference });
    expect(summary.map((line) => line.text)).toContain("Payment reference: BANK1234");
  });

  test("shows the time in Malaysia", () => {
    expect(lines.find((line) => line.startsWith("Placed:"))).toMatch(/12:30/);
  });

  test("labels the confirmed payment status on the existing summary image", () => {
    expect(lines).toContain("Payment status: Payment Under Review");
    const verifiedLines = buildOrderSummaryLines({ ...order, paymentStatus: "verified" }).map((line) => line.text);
    expect(verifiedLines).toContain("Payment status: Payment Confirmed");
  });
});
