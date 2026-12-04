import { PAYMENT_STATUS_LABELS, type PaymentStatus } from "@/lib/payment-receipt";

const badgeStyles: Record<PaymentStatus, string> = {
  awaiting_receipt: "border-[#d8d0c3] bg-[#f3efe7] text-[#496257]",
  pending_review: "border-[#f1d0a6] bg-[#fff8e9] text-[#875a16]",
  verified: "border-[#b9d8c3] bg-[#edf5ef] text-[#1d5b45]",
  rejected: "border-[#efc8b7] bg-[#fff0e5] text-[#8b3f22]",
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${badgeStyles[status]}`}>
      {PAYMENT_STATUS_LABELS[status]}
    </span>
  );
}
