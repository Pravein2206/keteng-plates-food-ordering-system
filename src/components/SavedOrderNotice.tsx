"use client";

import Link from "next/link";
import { useSavedOrder } from "@/lib/use-saved-order";
import { UiIcon } from "./UiIcon";

export function SavedOrderNotice() {
  const order = useSavedOrder();
  if (!order) return null;
  const awaitingReceipt = order.paymentStatus === "awaiting_receipt";

  return (
    <div
      role="status"
      className="state-enter mb-5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-2xl border border-[#e8cdb4] bg-[#fff8ed] p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-4"
    >
      <span className="flex size-10 items-center justify-center rounded-xl bg-brand-orange-soft text-brand-rust">
        <UiIcon name="receipt" size={21} />
      </span>
      <p className="text-sm leading-snug text-brand-green-dark">
        <span className="block font-semibold">
          Order <span className="font-mono wrap-anywhere">{order.reference}</span> is saved on this phone.
        </span>
        <span className="mt-1 block text-text-muted">
          {awaitingReceipt
            ? "Open it to check payment status or upload a receipt."
            : "Check its latest progress."}
        </span>
      </p>
      <Link
        href="/payment"
        className="touch-feedback col-start-2 inline-flex min-h-11 items-center gap-2 justify-self-start rounded-xl bg-brand-green px-3 text-sm font-bold text-white hover:bg-brand-green-dark sm:col-start-auto"
      >
        {awaitingReceipt ? "Upload receipt" : "Track order"}
        <UiIcon name="arrow-up-right" size={16} />
      </Link>
    </div>
  );
}
