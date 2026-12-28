"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { isOrderReference } from "@/lib/order-reference";
import {
  getFulfillmentStatusLabel,
  getNextFulfillmentStatus,
  isFulfillmentStatus,
  type DeliveryUpdate,
  type FulfillmentStatus,
} from "@/lib/order-tracking";

type Delivery = {
  reference: string;
  address: string;
  batch: string;
  fulfillmentStatus: FulfillmentStatus;
};

const primaryButton = "touch-feedback min-h-12 rounded-xl bg-brand-green px-5 py-3 font-bold text-white hover:bg-brand-green-dark disabled:cursor-wait disabled:opacity-60";

export function RiderDeliverySearch() {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [pending, setPending] = useState<"search" | "update" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [noMatch, setNoMatch] = useState(false);
  const nextStatus = delivery && getNextFulfillmentStatus(delivery.fulfillmentStatus);

  async function requestDelivery(next?: DeliveryUpdate) {
    if (pending) return;
    setError("");
    setNoMatch(false);
    setConfirming(false);
    if (!next) setDelivery(null);

    const target = next ? delivery?.reference : reference;
    if (!isOrderReference(target)) {
      setError("Enter the full reference, such as 0001 or a KP- code.");
      return;
    }

    setPending(next ? "update" : "search");
    try {
      const response = await fetch("/api/rider/deliveries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: target, nextStatus: next, confirmed: next === "delivered" && confirming }),
      });
      if (response.status === 401) {
        setDelivery(null);
        router.replace("/rider/login");
        return;
      }
      if (response.status === 404) {
        // The order may have been reassigned since the last lookup.
        setDelivery(null);
        setNoMatch(true);
        return;
      }
      if (!response.ok) {
        const result = await response.json();
        setError(typeof result.error === "string" ? result.error : "Could not load this delivery. Try again.");
        return;
      }
      const result: Delivery = await response.json();
      if (result.reference !== target || !isFulfillmentStatus(result.fulfillmentStatus) ||
          (next && result.fulfillmentStatus !== next)) {
        setError("Could not confirm the delivery status. Search again.");
        return;
      }
      setDelivery(result);
    } catch {
      setError("Could not reach the delivery service. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void requestDelivery();
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <section className="rounded-3xl border border-border bg-surface p-5 shadow-card sm:p-7">
        <h1 className="text-2xl font-bold tracking-tight text-brand-green-dark sm:text-3xl">Find a delivery</h1>
        <form onSubmit={search} className="mt-5 flex flex-col gap-3">
          <label htmlFor="delivery-reference" className="font-semibold text-brand-green-dark">Order reference</label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="delivery-reference"
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-[#d8d0c3] bg-background px-3 font-mono text-base text-brand-green-dark"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={43}
              placeholder="0001 or KP-…"
              required
              value={reference}
              disabled={pending !== null}
              onChange={(event) => {
                setReference(event.target.value);
                setDelivery(null);
                setConfirming(false);
                setNoMatch(false);
                setError("");
              }}
            />
            <button type="submit" className={primaryButton} disabled={pending !== null}>
              {pending === "search" ? "Searching…" : "Search"}
            </button>
          </div>
        </form>
        {noMatch ? (
          <p role="status" className="mt-4 text-sm text-text-muted">
            No matching delivery found. Check the reference and try again.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-4 rounded-xl bg-brand-orange-soft p-3 text-sm text-[#8b3f22]">{error}</p>
        ) : null}
      </section>

      {delivery ? (
        <article aria-labelledby="delivery-heading" className="mt-5 rounded-3xl border border-border bg-surface p-5 shadow-card sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="delivery-heading" className="wrap-anywhere font-mono text-xl font-bold text-brand-green-dark">
              {delivery.reference}
            </h2>
            <p role="status" className="rounded-full bg-[#edf5ef] px-3 py-1.5 text-sm font-bold text-brand-green">
              {getFulfillmentStatusLabel(delivery.fulfillmentStatus)}
            </p>
          </div>
          <dl className="mt-5 space-y-4">
            <div>
              <dt className="text-sm font-semibold text-text-muted">Delivery destination</dt>
              <dd className="mt-1 wrap-anywhere whitespace-pre-wrap font-medium text-brand-green-dark">{delivery.address}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold text-text-muted">Delivery batch</dt>
              <dd className="mt-1 wrap-anywhere font-medium text-brand-green-dark">{delivery.batch}</dd>
            </div>
          </dl>
          {confirming ? (
            <div className="mt-5 rounded-2xl bg-surface-muted p-4">
              <p className="wrap-anywhere font-semibold text-brand-green-dark">
                Confirm that order {delivery.reference} has been delivered?
              </p>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                <button type="button" className={primaryButton} onClick={() => void requestDelivery("delivered")}>
                  Confirm delivery
                </button>
                <button
                  type="button"
                  className="min-h-12 rounded-xl border border-brand-green px-5 font-bold text-brand-green"
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : nextStatus ? (
            <button
              type="button"
              className={`mt-5 w-full ${primaryButton}`}
              disabled={pending !== null}
              onClick={() => nextStatus === "delivered" ? setConfirming(true) : void requestDelivery(nextStatus)}
            >
              {pending === "update" ? "Updating…" : `Mark ${getFulfillmentStatusLabel(nextStatus)}`}
            </button>
          ) : null}
        </article>
      ) : null}
    </main>
  );
}
