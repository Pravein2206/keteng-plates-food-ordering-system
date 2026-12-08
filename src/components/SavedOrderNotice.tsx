"use client";

import Link from "next/link";
import { useSavedOrder } from "@/lib/use-saved-order";

export function SavedOrderNotice() {
  const order = useSavedOrder();
  if (!order) return null;
  const awaitingReceipt = order.paymentStatus === "awaiting_receipt";

  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f1d0a6] bg-[#fff8e9] p-4 text-[#875a16]"
    >
      <p>
        Order <span className="font-mono font-semibold">{order.reference}</span> is saved on this phone.
        {awaitingReceipt
          ? " Open it to check payment status or upload a receipt."
          : " Check its latest progress."}
      </p>
      <Link
        href="/payment"
        className="inline-flex min-h-11 items-center rounded-xl bg-[#e87932] px-4 font-bold text-white hover:bg-[#c85e1e]"
      >
        {awaitingReceipt ? "Upload receipt" : "Track order"}
      </Link>
    </div>
  );
}
