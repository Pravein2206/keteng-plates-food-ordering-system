"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { dispatchSnapshot, type DispatchBatch, type DispatchOrder, type DispatchRider } from "@/lib/dispatch";
import { getFulfillmentStatusLabel } from "@/lib/order-tracking";
import { StaffDayPicker } from "./StaffDayPicker";

type Assignment = { scope: "group" | "order"; orders: DispatchOrder[]; riderId: string };

function RiderPicker({ riders, orders, scope, assign }: {
  riders: DispatchRider[];
  orders: DispatchOrder[];
  scope: Assignment["scope"];
  assign: (assignment: Assignment) => void;
}) {
  const group = scope === "group";
  const order = orders[0];
  const label = group ? "Rider for this stop" : `Rider for ${order.reference}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const riderId = new FormData(event.currentTarget).get("rider");
    if (typeof riderId === "string" && riderId) assign({ scope, orders, riderId });
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-2 sm:flex-row">
      <select name="rider" aria-label={label} required defaultValue=""
        className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-white px-3 text-base">
        <option value="" disabled>Choose rider</option>
        {riders.map(rider => <option key={rider.id} value={rider.id}>{rider.label}</option>)}
      </select>
      <button type="submit" className="touch-feedback min-h-11 rounded-xl bg-brand-green px-4 py-2 text-sm font-bold text-white hover:bg-brand-green-dark disabled:opacity-60">
        {group ? "Assign group" : order.riderId ? "Reassign order" : "Assign order"}
      </button>
    </form>
  );
}

export function DispatchDashboard({ date, today, batches, riders }: {
  date: string;
  today: string;
  batches: DispatchBatch[];
  riders: DispatchRider[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState("");
  const busy = saving || refreshing;
  const labels = new Map(riders.map(rider => [rider.id, rider.label]));

  function refresh() {
    startRefresh(() => router.refresh());
  }

  async function assign({ scope, orders, riderId }: Assignment) {
    if (busy) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/staff/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date, scope, riderId, batchId: orders[0].batchId, address: orders[0].address.trim(),
          expected: dispatchSnapshot(orders),
        }),
      });
      if (response.status === 401) {
        window.location.replace("/staff/login");
        return;
      }
      if (!response.ok) {
        const result = await response.json();
        setError(typeof result.error === "string" ? result.error : "Could not save the assignment. Please try again.");
        if (response.status !== 409) return;
      }
      refresh();
    } catch {
      setError("Could not save the assignment. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
      <header className="rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-6">
        <h1 className="text-3xl font-bold tracking-tight text-brand-green-dark">Dispatch</h1>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <StaffDayPicker id="dispatch-date" date={date} today={today}
            onChange={next => {
              if (!busy) router.push(`/staff/dispatch?date=${next}`);
            }}
          />
          <button type="button" onClick={refresh} disabled={busy}
            className="min-h-11 rounded-xl border border-border px-3 font-semibold text-brand-green">
            {saving ? "Saving…" : refreshing ? "Refreshing…" : "Refresh now"}
          </button>
        </div>
        {error ? <p role="alert" className="mt-3 rounded-xl bg-brand-orange-soft p-3 text-[#8b3f22]">{error}</p> : null}
      </header>
      {!batches.length ? (
        <p role="status" className="mt-5 rounded-2xl bg-surface p-5 text-text-muted">
          No verified orders awaiting delivery for this day.
        </p>
      ) : (
        <fieldset disabled={busy || !riders.length} className="min-w-0">
          {!riders.length ? <p role="status" className="mt-4 text-text-muted">No eligible riders available.</p> : null}
          {batches.map(batch => (
            <section key={batch.id} className="mt-6">
              <h2 className="wrap-anywhere text-xl font-bold text-brand-green-dark">
                {[...new Set(batch.stops.flatMap(stop => stop.orders.map(order => order.batchLabel)))].join(" / ")}
              </h2>
              <p className="mb-3 text-sm text-text-muted">
                {batch.stops.length} {batch.stops.length === 1 ? "stop" : "stops"} · {batch.count} {batch.count === 1 ? "order" : "orders"}
              </p>
              <div className="grid gap-4 lg:grid-cols-2">
                {batch.stops.map(stop => (
                  <article key={stop.address} className="min-w-0 rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-5">
                    <h3 className="wrap-anywhere whitespace-pre-wrap font-bold text-brand-green-dark">{stop.address}</h3>
                    <p className="mb-3 mt-1 text-sm text-text-muted">
                      {stop.orders.length} {stop.orders.length === 1 ? "order" : "orders"}
                    </p>
                    {stop.orders.length > 1 ? (
                      <RiderPicker scope="group" riders={riders} orders={stop.orders} assign={assign} />
                    ) : null}
                    <ul className="mt-3 divide-y divide-border">
                      {stop.orders.map(order => (
                        <li key={order.id} className="space-y-2 py-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="wrap-anywhere font-mono text-brand-green-dark">{order.reference}</strong>
                            <span className="text-sm font-semibold text-brand-green">{getFulfillmentStatusLabel(order.status)}</span>
                          </div>
                          <p className="wrap-anywhere text-sm text-text-muted">{order.batchLabel}</p>
                          <p className={order.riderId ? "wrap-anywhere text-sm font-bold text-brand-green" : "text-sm font-bold text-[#875a16]"}>
                            {order.riderId ? `Assigned to ${labels.get(order.riderId) ?? "unavailable rider"}` : "Unassigned"}
                          </p>
                          <RiderPicker scope="order" riders={riders} orders={[order]} assign={assign} />
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </fieldset>
      )}
    </main>
  );
}
