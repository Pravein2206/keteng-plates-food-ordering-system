"use client";

// On the home page: reminds the customer that an order on this phone still needs
// its payment receipt, with a link back to the payment step.
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { getBrowserStorage } from "@/lib/cart-storage";
import { loadSavedOrder } from "@/lib/pending-order";

const noSubscription = () => () => {};

function readAwaitingReference(): string | null {
  const order = loadSavedOrder(getBrowserStorage());
  return order?.paymentStatus === "awaiting_receipt" ? order.reference : null;
}

export function SavedOrderNotice() {
  const reference = useSyncExternalStore(noSubscription, readAwaitingReference, () => null);
  if (!reference) return null;

  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f1d0a6] bg-[#fff8e9] p-4 text-[#875a16]"
    >
      <p>
        Order <span className="font-mono font-semibold">{reference}</span> is waiting for your payment receipt.
      </p>
      <Link
        href="/payment"
        className="inline-flex min-h-11 items-center rounded-xl bg-[#e87932] px-4 font-bold text-white hover:bg-[#c85e1e]"
      >
        Upload receipt
      </Link>
    </div>
  );
}
