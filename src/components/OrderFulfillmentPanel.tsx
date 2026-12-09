"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  getFulfillmentStatusLabel,
  getNextFulfillmentStatus,
  type FulfillmentStatus,
} from "@/lib/order-tracking";
import type { PaymentStatus } from "@/lib/payment-receipt";

const nextActionLabels: Partial<Record<FulfillmentStatus, string>> = {
  not_started: "Start preparation",
  preparing: "Mark Ready for Delivery",
  ready_for_delivery: "Mark Out for Delivery",
  out_for_delivery: "Mark Received by Customer",
};

export function OrderFulfillmentPanel({
  orderId,
  paymentStatus,
  fulfillmentStatus,
}: {
  orderId: number;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const nextStatus = getNextFulfillmentStatus(fulfillmentStatus);
  const canAdvance = paymentStatus === "verified" && nextStatus !== null;

  const advance = async () => {
    if (!nextStatus || !canAdvance || isSaving) return;
    setIsSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/staff/orders/${orderId}/fulfillment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextStatus }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        setError(
          typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
            ? body.error
            : "Could not update order progress. Please try again.",
        );
        return;
      }
      router.refresh();
    } catch {
      setError("Could not update order progress. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-label={`Fulfillment for order ${orderId}`}
      className="min-w-0 rounded-2xl border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#627269]">Fulfillment</h3>
          <p className="mt-1 font-semibold text-brand-green-dark" role="status">
            <span key={fulfillmentStatus} className="state-enter inline-block">{getFulfillmentStatusLabel(fulfillmentStatus)}</span>
          </p>
        </div>
        {canAdvance ? (
          <button
            type="button"
            onClick={() => void advance()}
            disabled={isSaving}
            className="touch-feedback min-h-11 w-full rounded-xl bg-brand-green px-4 py-2 text-sm font-bold text-white hover:bg-brand-green-dark disabled:cursor-wait disabled:opacity-60 sm:w-auto"
          >
            {isSaving ? "Saving…" : nextActionLabels[fulfillmentStatus]}
          </button>
        ) : null}
      </div>
      {paymentStatus !== "verified" ? (
        <p className="mt-2 text-sm text-[#627269]">Fulfillment can start after payment is confirmed.</p>
      ) : null}
      {fulfillmentStatus === "received_by_customer" ? (
        <p className="mt-2 text-sm text-[#627269]">The order has been marked as received.</p>
      ) : null}
      {error ? (
        <p role="alert" className="state-enter mt-3 rounded-xl border border-[#efc8b7] bg-brand-orange-soft p-3 text-sm text-[#8b3f22]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
