import { describe, expect, test } from "vitest";
import {
  buildOrderCancelledMessage,
  buildPaymentRejectedMessage,
  buildWhatsAppLink,
  toWhatsAppNumber,
} from "@/lib/whatsapp";

describe("toWhatsAppNumber", () => {
  test.each([
    ["+60123456789", "60123456789"],
    ["+601123456789", "601123456789"],
    ["+60312345678", "60312345678"],
  ])("turns %s into %s", (input, expected) => {
    expect(toWhatsAppNumber(input)).toBe(expected);
  });

  test.each(["", "0123456789", "+6512345678", "+60 12"])("rejects %j", (input) => {
    expect(toWhatsAppNumber(input)).toBeNull();
  });
});

describe("payment rejected WhatsApp message", () => {
  const message = buildPaymentRejectedMessage({
    reference: "KP-TEST-2345-ABCD",
    totalSen: 2500,
    reason: "Wrong amount",
  });

  test("contains only the reference, amount and reason", () => {
    expect(message).toBe(
      "Hi, this is Keteng Plates about order KP-TEST-2345-ABCD (RM25.00). " +
        "We could not verify your payment: Wrong amount. Please reply here with the correct receipt.",
    );
  });

  test("builds a wa.me link with the message safely encoded", () => {
    const link = buildWhatsAppLink("+60123456789", message);
    expect(link).not.toBeNull();
    const url = new URL(link!);
    expect(url.origin).toBe("https://wa.me");
    expect(url.pathname).toBe("/60123456789");
    expect(url.searchParams.get("text")).toBe(message);
  });

  test("returns null when the phone number cannot be used", () => {
    expect(buildWhatsAppLink("not a phone", message)).toBeNull();
  });
});

describe("order cancelled WhatsApp message", () => {
  test("tells the customer the order is cancelled, without asking for a receipt", () => {
    expect(
      buildOrderCancelledMessage({ reference: "KP-TEST-2345-ABCD", totalSen: 2500, reason: "No payment received in time" }),
    ).toBe(
      "Hi, this is Keteng Plates about order KP-TEST-2345-ABCD (RM25.00). " +
        "Your order has been cancelled: No payment received in time. If you think this is a mistake, please reply here.",
    );
  });
});
