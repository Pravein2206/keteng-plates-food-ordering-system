"use client";

// Payment review for one order in the staff queue (US05):
// view receipt, Verify / Reject (with reason) / Undo, and WhatsApp for rejections.
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  describeRejection,
  getAllowedReviewActions,
  REJECTION_REASON_LABELS,
  REJECTION_REASONS,
  REVIEW_NOTE_MAX_LENGTH,
  type PaymentStatus,
  type RejectionReason,
  type ReviewRequest,
} from "@/lib/payment-receipt";
import { buildPaymentRejectedMessage, buildWhatsAppLink } from "@/lib/whatsapp";
import { PaymentStatusBadge } from "./PaymentStatusBadge";

export type PaymentReviewOrder = {
  id: number;
  reference: string;
  totalSen: number;
  phoneNumber: string;
  paymentStatus: PaymentStatus;
  paymentReference: string | null;
  rejectionReason: RejectionReason | null;
  rejectionNote: string | null;
};

const buttonBase = "min-h-11 rounded-xl px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-60";

export function PaymentReviewPanel({ order }: { order: PaymentReviewOrder }) {
  const router = useRouter();
  const [isRejecting, setIsRejecting] = useState(false);
  const [reason, setReason] = useState<RejectionReason | "">("");
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const actions = getAllowedReviewActions(order.paymentStatus);
  const reasonId = `reject-reason-${order.id}`;
  const noteId = `reject-note-${order.id}`;

  const send = async (request: ReviewRequest) => {
    setIsSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/staff/orders/${order.id}/payment-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        setError(
          typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
            ? body.error
            : "Could not save the payment review. Please try again.",
        );
        // Someone else changed it: show the latest status.
        if (response.status === 409) router.refresh();
        return;
      }
      setIsRejecting(false);
      setReason("");
      setNote("");
      router.refresh();
    } catch {
      setError("Could not save the payment review. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleReject = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reason) {
      setError("Choose a reason for rejecting this payment.");
      return;
    }
    if (reason === "other" && !note.trim()) {
      setError("Type the reason when choosing Other.");
      return;
    }
    void send({ action: "reject", reason, note: note.trim() || null });
  };

  const whatsAppLink =
    order.paymentStatus === "rejected" && order.rejectionReason
      ? buildWhatsAppLink(
          order.phoneNumber,
          buildPaymentRejectedMessage({
            reference: order.reference,
            totalSen: order.totalSen,
            reason: describeRejection(order.rejectionReason, order.rejectionNote),
          }),
        )
      : null;

  return (
    <section aria-label={`Payment for ${order.reference}`} className="mt-4 rounded-2xl border border-[#e6dfd3] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#819087]">Payment</h3>
        <PaymentStatusBadge status={order.paymentStatus} />
      </div>

      {order.paymentStatus === "awaiting_receipt" ? (
        <p className="mt-2 text-sm text-[#627269]">The customer has not uploaded a receipt yet.</p>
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
          <span>
            Payment reference:{" "}
            <span className="font-mono font-semibold text-[#143f31]">{order.paymentReference ?? "—"}</span>
          </span>
        </div>
      )}

      {order.paymentStatus === "rejected" && order.rejectionReason ? (
        <p className="mt-2 text-sm text-[#8b3f22]">
          Rejected: {REJECTION_REASON_LABELS[order.rejectionReason]}
          {order.rejectionNote ? ` · ${order.rejectionNote}` : ""}
        </p>
      ) : null}

      {actions.length > 0 && !isRejecting ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {actions.includes("verify") ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void send({ action: "verify" })}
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
              className={`${buttonBase} border border-[#a94816] text-[#a94816] hover:bg-[#fff0e5]`}
            >
              Reject…
            </button>
          ) : null}
          {whatsAppLink ? (
            <a
              href={whatsAppLink}
              target="_blank"
              rel="noopener noreferrer"
              className={`${buttonBase} inline-flex items-center bg-[#1f8f4e] text-white hover:bg-[#17703d]`}
            >
              Message customer on WhatsApp
            </a>
          ) : null}
          {actions.includes("undo") ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void send({ action: "undo" })}
              className={`${buttonBase} border border-[#d8d0c3] text-[#496257] hover:bg-[#f3efe7]`}
            >
              Undo (back to Needs review)
            </button>
          ) : null}
        </div>
      ) : null}

      {isRejecting ? (
        <form onSubmit={handleReject} noValidate className="mt-3 flex flex-col gap-3">
          <fieldset>
            <legend className="text-sm font-semibold">
              Why are you rejecting this payment?
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {REJECTION_REASONS.map((option) => (
                <label
                  key={option}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[#d8d0c3] px-3 text-sm"
                >
                  <input
                    type="radio"
                    name={reasonId}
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
                ? "This reason is included in the WhatsApp message to the customer."
                : "Notes are for staff only."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={isSaving} className={`${buttonBase} bg-[#a94816] text-white hover:bg-[#8b3f22]`}>
              {isSaving ? "Saving…" : "Reject payment"}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setIsRejecting(false);
                setError("");
              }}
              className={`${buttonBase} border border-[#d8d0c3] text-[#496257] hover:bg-[#f3efe7]`}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-[#efc8b7] bg-[#fff0e5] p-3 text-sm text-[#8b3f22]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
