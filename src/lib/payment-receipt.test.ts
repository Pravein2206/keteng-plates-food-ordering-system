import { describe, expect, test } from "vitest";
import {
  checkPaymentReference,
  checkReceiptFile,
  checkReviewRequest,
  describeRejection,
  getAllowedReviewActions,
  isPaymentStatus,
  rejectionReasonsFor,
  RECEIPT_MAX_BYTES,
  RECEIPT_TOO_LARGE_MESSAGE,
  RECEIPT_WRONG_TYPE_MESSAGE,
} from "@/lib/payment-receipt";

describe("checkReceiptFile", () => {
  test.each([
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["application/pdf", "pdf"],
  ])("accepts %s and saves it as .%s", (type, extension) => {
    expect(checkReceiptFile({ type, size: 200_000 })).toEqual({ ok: true, contentType: type, extension });
  });

  test("accepts a file of exactly 5 MB", () => {
    expect(checkReceiptFile({ type: "image/png", size: RECEIPT_MAX_BYTES }).ok).toBe(true);
  });

  test("rejects a file over 5 MB with the screenshot advice", () => {
    expect(checkReceiptFile({ type: "application/pdf", size: RECEIPT_MAX_BYTES + 1 })).toEqual({
      ok: false,
      error: RECEIPT_TOO_LARGE_MESSAGE,
    });
  });

  test.each(["image/gif", "image/heic", "text/plain", ""])("rejects type %j", (type) => {
    expect(checkReceiptFile({ type, size: 1000 })).toEqual({ ok: false, error: RECEIPT_WRONG_TYPE_MESSAGE });
  });

  test("rejects an empty file", () => {
    expect(checkReceiptFile({ type: "image/png", size: 0 }).ok).toBe(false);
  });
});

describe("checkPaymentReference", () => {
  test("trims and accepts a normal bank reference", () => {
    expect(checkPaymentReference("  M1234 5678/AB  ")).toEqual({ ok: true, value: "M1234 5678/AB" });
  });

  test.each([
    ["", "Enter the reference ID"],
    ["   ", "Enter the reference ID"],
    ["A-1", "too short"],
    ["REF<script>", "Use only"],
    ["X".repeat(41), "Use only"],
  ])("rejects %j", (input, message) => {
    const result = checkPaymentReference(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });
});

describe("payment status", () => {
  test("recognises only the four statuses", () => {
    expect(isPaymentStatus("pending_review")).toBe(true);
    expect(isPaymentStatus("paid")).toBe(false);
    expect(isPaymentStatus(null)).toBe(false);
  });

  test("staff verify only receipts that need review, can reject unpaid orders, and undo decisions", () => {
    expect(getAllowedReviewActions("awaiting_receipt")).toEqual(["reject"]);
    expect(getAllowedReviewActions("pending_review")).toEqual(["verify", "reject"]);
    expect(getAllowedReviewActions("verified")).toEqual(["undo"]);
    expect(getAllowedReviewActions("rejected")).toEqual(["undo"]);
  });
});

describe("rejectionReasonsFor", () => {
  test("orders with a receipt get receipt reasons; unpaid orders get no-receipt reasons", () => {
    expect(rejectionReasonsFor("pending_review")).toEqual([
      "wrong_amount",
      "payment_not_received",
      "unclear_receipt",
      "other",
    ]);
    expect(rejectionReasonsFor("awaiting_receipt")).toEqual([
      "not_paid_in_time",
      "delivery_time_passed",
      "customer_cancelled",
      "other",
    ]);
  });

  test("the new reasons are accepted by the review request check", () => {
    expect(checkReviewRequest({ action: "reject", reason: "customer_cancelled" })).toEqual({
      ok: true,
      request: { action: "reject", reason: "customer_cancelled", note: null },
    });
  });
});

describe("checkReviewRequest", () => {
  test("accepts marking the customer as messaged", () => {
    expect(checkReviewRequest({ action: "mark_messaged" })).toEqual({
      ok: true,
      request: { action: "mark_messaged" },
    });
  });

  test("accepts verify and undo", () => {
    expect(checkReviewRequest({ action: "verify" })).toEqual({ ok: true, request: { action: "verify" } });
    expect(checkReviewRequest({ action: "undo" })).toEqual({ ok: true, request: { action: "undo" } });
  });

  test("accepts a preset rejection reason with an optional note", () => {
    expect(checkReviewRequest({ action: "reject", reason: "wrong_amount" })).toEqual({
      ok: true,
      request: { action: "reject", reason: "wrong_amount", note: null },
    });
    expect(
      checkReviewRequest({ action: "reject", reason: "payment_not_received", note: "  checked 2pm  " }),
    ).toEqual({ ok: true, request: { action: "reject", reason: "payment_not_received", note: "checked 2pm" } });
  });

  test("requires typed text for Other", () => {
    expect(checkReviewRequest({ action: "reject", reason: "other", note: "  " }).ok).toBe(false);
    expect(checkReviewRequest({ action: "reject", reason: "other", note: "Paid to wrong account" }).ok).toBe(true);
  });

  test.each([
    null,
    "verify",
    {},
    { action: "delete" },
    { action: "reject" },
    { action: "reject", reason: "too_late" },
    { action: "reject", reason: "wrong_amount", note: 5 },
    { action: "reject", reason: "wrong_amount", note: "x".repeat(301) },
  ])("rejects invalid body %j", (body) => {
    expect(checkReviewRequest(body).ok).toBe(false);
  });
});

describe("describeRejection", () => {
  test("uses the label for preset reasons and the typed text for Other", () => {
    expect(describeRejection("wrong_amount", "internal note")).toBe("Wrong amount");
    expect(describeRejection("other", "Paid to wrong account")).toBe("Paid to wrong account");
  });
});
