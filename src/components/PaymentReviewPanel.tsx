"use client";

// Payment review for one order in the staff queue (US05):
// view receipt, Verify / Reject (with reason, then message the customer) / Undo.
// Orders still awaiting a receipt can also be rejected (e.g. not paid in time);
// they get their own reasons and an "order cancelled" message.
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  describeRejection,
  getAllowedReviewActions,
  REJECTION_REASON_LABELS,
  rejectionReasonsFor,
  REVIEW_NOTE_MAX_LENGTH,
  type PaymentStatus,
  type RejectionReason,
  type ReviewRequest,
} from "@/lib/payment-receipt";
import type { FulfillmentStatus } from "@/lib/order-tracking";
import {
  buildOrderCancelledMessage,
  buildPaymentRejectedMessage,
  buildWhatsAppLink,
  toWhatsAppNumber,
} from "@/lib/whatsapp";
import { PaymentStatusBadge } from "./PaymentStatusBadge";

export type PaymentReviewOrder = {
  id: number;
  reference: string;
  totalSen: number;
  phoneNumber: string;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus | null;
  paymentReference: string | null;
  rejectionReason: RejectionReason | null;
  rejectionNote: string | null;
  customerMessagedAt: string | null;
};

const buttonBase = "touch-feedback min-h-11 rounded-xl px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-60";
const outlineButton = `${buttonBase} border border-[#d8d0c3] bg-white text-[#496257] hover:bg-[#f3efe7]`;

function formatMessagedAt(value: string): string {
  return new Date(value).toLocaleString("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function PaymentReviewPanel({ order }: { order: PaymentReviewOrder }) {
  const router = useRouter();
  const [isRejecting, setIsRejecting] = useState(false);
  const [reason, setReason] = useState<RejectionReason | "">("");
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const hasStartedFulfillment = order.fulfillmentStatus !== null && order.fulfillmentStatus !== "not_started";
  const actions = getAllowedReviewActions(order.paymentStatus).filter(
    (action) => !(action === "undo" && order.paymentStatus === "verified" && hasStartedFulfillment),
  );
  // Every uploaded receipt comes with a payment reference, so this tells us if there was one.
  const hasReceipt = order.paymentReference !== null;
  const buildMessage = hasReceipt ? buildPaymentRejectedMessage : buildOrderCancelledMessage;
  const reasonGroup = `reject-reason-${order.id}`;
  const noteId = `reject-note-${order.id}`;

  const whatsAppLinkFor = (rejectionReason: RejectionReason, rejectionNote: string | null) =>
    buildWhatsAppLink(
      order.phoneNumber,
      buildMessage({
        reference: order.reference,
        totalSen: order.totalSen,
        reason: describeRejection(rejectionReason, rejectionNote),
      }),
    );
  const canMessage = toWhatsAppNumber(order.phoneNumber) !== null;

  // Sends one review action. Returns true when it was saved.
  const send = async (request: ReviewRequest): Promise<boolean> => {
    try {
      const response = await fetch(`/api/staff/orders/${order.id}/payment-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (response.ok) return true;
      const body: unknown = await response.json().catch(() => null);
      setError(
        typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
          ? body.error
          : "Could not save the payment review. Please try again.",
      );
      return false;
    } catch {
      setError("Could not save the payment review. Check your connection and try again.");
      return false;
    }
  };

  const run = async (work: () => Promise<void>) => {
    setIsSaving(true);
    setError("");
    try {
      await work();
    } finally {
      setIsSaving(false);
      router.refresh();
    }
  };

  // Saves the rejection; with messageCustomer, then opens WhatsApp with the message.
  const reject = (messageCustomer: boolean) => {
    if (!reason) {
      setError("Choose a reason for rejecting this payment.");
      return;
    }
    const trimmedNote = note.trim() || null;
    if (reason === "other" && !trimmedNote) {
      setError("Type the reason when choosing Other.");
      return;
    }

    const link = messageCustomer ? whatsAppLinkFor(reason, trimmedNote) : null;
    // Open the tab now, while the click is still happening, or the browser blocks it.
    // It only goes to WhatsApp once the rejection is saved.
    const whatsAppTab = link ? window.open("", "_blank") : null;

    void run(async () => {
      const rejected = await send({ action: "reject", reason, note: trimmedNote });
      if (!rejected) {
        whatsAppTab?.close();
        return;
      }
      setIsRejecting(false);
      setReason("");
      setNote("");
      if (whatsAppTab && link) {
        whatsAppTab.opener = null;
        whatsAppTab.location.href = link;
        await send({ action: "mark_messaged" });
      }
    });
  };

  const handleMessageCustomer = () => {
    if (!order.rejectionReason) return;
    const link = whatsAppLinkFor(order.rejectionReason, order.rejectionNote);
    if (!link) return;
    window.open(link, "_blank", "noopener,noreferrer");
    void run(async () => {
      await send({ action: "mark_messaged" });
    });
  };

  return (
    <section aria-label={`Payment for ${order.reference}`} className="min-w-0 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#627269]">Payment</h3>
        <div role="status">
          {isSaving ? (
            <span className="text-sm font-semibold text-text-muted">Updating payment…</span>
          ) : (
            // No pill for "Needs review": it looked like a button that did nothing, and the
            // yellow card with Verify / Reject already says it. Screen readers still hear it.
            <span
              key={order.paymentStatus}
              className={order.paymentStatus === "pending_review" ? "sr-only" : "state-enter inline-block"}
            >
              <PaymentStatusBadge status={order.paymentStatus} />
            </span>
          )}
        </div>
      </div>

      {!hasReceipt ? (
        <p className="mt-2 text-sm text-[#496257]">
          {order.paymentStatus === "awaiting_receipt"
            ? "The customer has not uploaded a receipt yet."
            : "No receipt was uploaded."}
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <a
            href={`/api/staff/orders/${order.id}/receipt`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-semibold text-[#1d5b45] underline underline-offset-4"
          >
            View receipt
          </a>
          <span className="min-w-0 wrap-anywhere">
            Payment reference:{" "}
            <span className="font-mono font-semibold text-[#143f31]">{order.paymentReference ?? "—"}</span>
          </span>
        </div>
      )}

      {order.paymentStatus === "rejected" && order.rejectionReason ? (
        <div className="mt-2 text-sm">
          <p className="text-[#8b3f22]">
            Rejected: {REJECTION_REASON_LABELS[order.rejectionReason]}
            {order.rejectionNote ? ` · ${order.rejectionNote}` : ""}
          </p>
          <p className="mt-1 font-semibold text-[#143f31]">
            {order.customerMessagedAt
              ? `✓ Customer messaged on WhatsApp · ${formatMessagedAt(order.customerMessagedAt)}`
              : "Customer not messaged yet."}
          </p>
        </div>
      ) : null}

      {actions.length > 0 && !isRejecting ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {actions.includes("verify") ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void run(async () => void (await send({ action: "verify" })))}
              className={`${buttonBase} bg-[#1d5b45] text-white hover:bg-[#143f31]`}
            >
              Verify payment
            </button>
          ) : null}
          {actions.includes("reject") ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setIsRejecting(true);
                setError("");
              }}
              className={`${buttonBase} border border-[#a94816] bg-white text-[#a94816] hover:bg-[#fff0e5]`}
            >
              Reject
            </button>
          ) : null}
          {order.paymentStatus === "rejected" && order.rejectionReason && canMessage ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleMessageCustomer}
              className={
                order.customerMessagedAt
                  ? outlineButton
                  : `${buttonBase} bg-[#1f8f4e] text-white hover:bg-[#17703d]`
              }
            >
              {order.customerMessagedAt ? "Message again" : "Message customer on WhatsApp"}
            </button>
          ) : null}
          {actions.includes("undo") ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void run(async () => void (await send({ action: "undo" })))}
              className={outlineButton}
            >
              {hasReceipt ? "Undo (back to Needs review)" : "Undo (back to Awaiting receipt)"}
            </button>
          ) : null}
        </div>
      ) : null}

      {isRejecting ? (
        <form
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            reject(canMessage);
          }}
          noValidate className="mt-3 flex flex-col gap-3">
          <fieldset>
            <legend className="text-sm font-semibold">
              {hasReceipt ? "Why are you rejecting this payment?" : "Why are you rejecting this order?"}
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {rejectionReasonsFor(order.paymentStatus).map((option) => (
                <label
                  key={option}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[#d8d0c3] bg-white px-3 text-sm"
                >
                  <input
                    type="radio"
                    name={reasonGroup}
                    value={option}
                    checked={reason === option}
                    onChange={() => {
                      setReason(option);
                      setError("");
                    }}
                    className="size-4 accent-[#a94816]"
                  />
                  {REJECTION_REASON_LABELS[option]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={noteId} className="text-sm font-semibold">
              {reason === "other" ? "Reason (required)" : "Note (optional)"}
            </label>
            <textarea
              id={noteId}
              rows={2}
              maxLength={REVIEW_NOTE_MAX_LENGTH}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="mt-1 w-full rounded-xl border border-[#d8d0c3] bg-[#fffdf9] px-3 py-2 text-base"
            />
            <p className="text-xs text-[#627269]">
              {reason === "other"
                ? "The customer can see this reason in their order status and WhatsApp message."
                : "Notes are for staff only."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={isSaving} className={`${buttonBase} bg-[#a94816] text-white hover:bg-[#8b3f22]`}>
              {isSaving ? "Saving…" : canMessage ? "Reject and message customer" : "Reject"}
            </button>
            {canMessage ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => reject(false)}
                className={outlineButton}
              >
                Reject without message
              </button>
            ) : null}
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setIsRejecting(false);
                setError("");
              }}
              className={outlineButton}
            >
              Cancel
            </button>
          </div>
          {canMessage ? (
            <p className="text-xs text-[#627269]">
              WhatsApp opens with the message ready. Check it, then press send.
            </p>
          ) : null}
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="state-enter mt-3 rounded-xl border border-[#efc8b7] bg-brand-orange-soft p-3 text-sm text-[#8b3f22]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
