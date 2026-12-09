// Rules for payment receipts and payment review (US05).
// The database checks the same rules again (0005_payment_review.sql); these
// copies give the customer and staff clear messages before anything is sent.

export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

// File types the receipt bucket accepts, and the file extension we save them with.
const RECEIPT_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
} as const;

export type ReceiptContentType = keyof typeof RECEIPT_EXTENSIONS;

export const RECEIPT_TOO_LARGE_MESSAGE =
  "This file is too large (max 5 MB). Please take a screenshot of your receipt and upload that instead.";
export const RECEIPT_WRONG_TYPE_MESSAGE =
  "Please upload a JPG or PNG photo/screenshot, or a PDF receipt.";

export type ReceiptFileCheck =
  | { ok: true; contentType: ReceiptContentType; extension: string }
  | { ok: false; error: string };

export function checkReceiptFile(file: { type: string; size: number }): ReceiptFileCheck {
  if (!(file.type in RECEIPT_EXTENSIONS)) {
    return { ok: false, error: RECEIPT_WRONG_TYPE_MESSAGE };
  }
  if (file.size <= 0) {
    return { ok: false, error: "This file is empty. Please choose your receipt again." };
  }
  if (file.size > RECEIPT_MAX_BYTES) {
    return { ok: false, error: RECEIPT_TOO_LARGE_MESSAGE };
  }
  const contentType = file.type as ReceiptContentType;
  return { ok: true, contentType, extension: RECEIPT_EXTENSIONS[contentType] };
}

// The bank or e-wallet transaction reference the customer types in.
// Allowed: letters, digits, spaces and . / # -  (max 40), with at least 4 letters or digits.
export type PaymentReferenceCheck = { ok: true; value: string } | { ok: false; error: string };

export function checkPaymentReference(input: string): PaymentReferenceCheck {
  const value = input.trim();
  if (!value) {
    return { ok: false, error: "Enter the reference ID from your bank or e-wallet receipt." };
  }
  if (value.length > 40 || !/^[A-Za-z0-9 ./#-]+$/.test(value)) {
    return {
      ok: false,
      error: "Use only the letters and numbers from your receipt's reference ID (max 40 characters).",
    };
  }
  if (value.replace(/[^A-Za-z0-9]/g, "").length < 4) {
    return { ok: false, error: "This reference ID looks too short. Please check your receipt." };
  }
  return { ok: true, value };
}

// --- Payment status -----------------------------------------------------------

export const PAYMENT_STATUSES = ["awaiting_receipt", "pending_review", "verified", "rejected"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  awaiting_receipt: "Awaiting receipt",
  pending_review: "Needs review",
  verified: "Verified",
  rejected: "Rejected",
};

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return typeof value === "string" && (PAYMENT_STATUSES as readonly string[]).includes(value);
}

// --- Staff review ---------------------------------------------------------------

export const REJECTION_REASONS = [
  // For orders with a receipt (Needs review).
  "wrong_amount",
  "payment_not_received",
  "unclear_receipt",
  // For orders that never got a receipt (Awaiting receipt).
  "not_paid_in_time",
  "delivery_time_passed",
  "customer_cancelled",
  // Either.
  "other",
] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

export const REJECTION_REASON_LABELS: Record<RejectionReason, string> = {
  wrong_amount: "Wrong amount",
  payment_not_received: "Payment not received",
  unclear_receipt: "Wrong or unclear receipt",
  not_paid_in_time: "No payment received in time",
  delivery_time_passed: "Delivery time has passed",
  customer_cancelled: "Customer asked to cancel",
  other: "Other",
};

// The reasons staff can pick, depending on whether the customer uploaded a receipt.
// The database (0007_reject_unpaid_orders.sql) enforces the same rule.
export function rejectionReasonsFor(status: PaymentStatus): RejectionReason[] {
  if (status === "awaiting_receipt") {
    return ["not_paid_in_time", "delivery_time_passed", "customer_cancelled", "other"];
  }
  return ["wrong_amount", "payment_not_received", "unclear_receipt", "other"];
}

export const REVIEW_NOTE_MAX_LENGTH = 300;

export type ReviewAction = "verify" | "reject" | "undo";

// Which buttons staff see for each status.
export function getAllowedReviewActions(status: PaymentStatus): ReviewAction[] {
  switch (status) {
    case "awaiting_receipt":
      // E.g. never paid, or the delivery time has passed.
      return ["reject"];
    case "pending_review":
      return ["verify", "reject"];
    case "verified":
    case "rejected":
      return ["undo"];
    default:
      return [];
  }
}

export type ReviewRequest =
  | { action: "verify" }
  | { action: "undo" }
  | { action: "reject"; reason: RejectionReason; note: string | null }
  // Staff opened WhatsApp to tell the customer about a rejected payment.
  | { action: "mark_messaged" };

export type ReviewRequestCheck = { ok: true; request: ReviewRequest } | { ok: false; error: string };

// Checks a review request (used by the staff API route, which receives untrusted JSON).
export function checkReviewRequest(body: unknown): ReviewRequestCheck {
  if (typeof body !== "object" || body === null || !("action" in body)) {
    return { ok: false, error: "Invalid review request." };
  }
  const { action } = body;
  if (action === "verify" || action === "undo" || action === "mark_messaged") {
    return { ok: true, request: { action } };
  }
  if (action !== "reject") return { ok: false, error: "Invalid review request." };

  const reason = "reason" in body ? body.reason : undefined;
  if (typeof reason !== "string" || !(REJECTION_REASONS as readonly string[]).includes(reason)) {
    return { ok: false, error: "Choose a reason for rejecting this payment." };
  }
  const rawNote = "note" in body ? body.note : undefined;
  if (rawNote !== undefined && rawNote !== null && typeof rawNote !== "string") {
    return { ok: false, error: "Invalid review request." };
  }
  const note = rawNote?.trim() || null;
  if (reason === "other" && !note) {
    return { ok: false, error: "Type the reason when choosing Other." };
  }
  if (note && note.length > REVIEW_NOTE_MAX_LENGTH) {
    return { ok: false, error: `Keep the note under ${REVIEW_NOTE_MAX_LENGTH} characters.` };
  }
  return { ok: true, request: { action: "reject", reason: reason as RejectionReason, note } };
}

// The reason shown to the customer: the label, or the typed text for "Other".
export function describeRejection(reason: RejectionReason, note: string | null): string {
  return reason === "other" && note ? note : REJECTION_REASON_LABELS[reason];
}
