"use client";

// Kitchen totals screen (US06).
// The numbers never change while staff are looking at them:
// - every minute we quietly check; if totals changed, a bar offers "Show latest"
// - when staff come back to this tab/app, we update straight away (they were not looking)
// - "Refresh now" updates on demand
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KitchenSection, KitchenTotals } from "@/lib/kitchen-totals";

export const BACKGROUND_CHECK_MS = 60_000;

function formatTime(moment: number): string {
  return new Date(moment).toLocaleTimeString("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "numeric",
    minute: "2-digit",
  });
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function SectionCard({ section, emptyText }: { section: KitchenSection; emptyText: string }) {
  const isWholeDay = section.id === "whole-day";
  const totalQuantity = section.groups.flatMap((group) => group.items).reduce((sum, item) => sum + item.quantity, 0);

  return (
    <section
      aria-labelledby={`kitchen-${section.id}`}
      className={`rounded-3xl border p-4 shadow-card sm:p-6 ${
        isWholeDay ? "border-[#b9d8c3] bg-[#f0f8f2]" : "border-[#e6dfd3] bg-white"
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`kitchen-${section.id}`} className="text-xl font-bold text-[#143f31]">
          {section.label}
        </h2>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-text-muted">
          <p>{plural(section.verifiedOrders, "paid order")}</p>
          {isWholeDay ? <p className="font-bold text-brand-green-dark">{plural(totalQuantity, "item")} to prepare</p> : null}
        </div>
      </div>

      {section.groups.length === 0 ? (
        <p className="mt-3 text-[#627269]">{emptyText}</p>
      ) : (
        section.groups.map((group) => (
          <div key={group.kind} className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#627269]">{group.label}</h3>
            <ul className="mt-1 divide-y divide-black/5">
              {group.items.map((item) => (
                <li key={item.menuItemId} className="flex min-h-12 items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 text-base text-[#143f31]">{item.name}</span>
                  <span className="min-w-9 shrink-0 rounded-lg bg-surface-muted px-2 py-1 text-center text-2xl leading-none font-bold text-brand-green-dark tabular-nums">
                    {item.quantity}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

export function KitchenTotalsView({
  date,
  today,
  initialTotals,
  loadedAt,
}: {
  date: string;
  today: string;
  initialTotals: KitchenTotals;
  loadedAt: string;
}) {
  const router = useRouter();
  const [totals, setTotals] = useState(initialTotals);
  const [updatedAt, setUpdatedAt] = useState(() => new Date(loadedAt).getTime());
  const [newerTotals, setNewerTotals] = useState<KitchenTotals | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  // What is on screen, for comparing in the background check.
  const shownRef = useRef(JSON.stringify(initialTotals));

  const fetchTotals = useCallback(async (): Promise<KitchenTotals | null> => {
    const response = await fetch(`/api/staff/kitchen?date=${date}`, { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/staff/login");
      return null;
    }
    if (!response.ok) throw new Error("Could not load the kitchen totals.");
    const body = (await response.json()) as { totals: KitchenTotals };
    return body.totals;
  }, [date, router]);

  const show = useCallback((latest: KitchenTotals) => {
    shownRef.current = JSON.stringify(latest);
    setTotals(latest);
    setNewerTotals(null);
    setUpdatedAt(Date.now());
  }, []);

  const refreshNow = useCallback(async () => {
    setIsRefreshing(true);
    setRefreshError("");
    try {
      const latest = await fetchTotals();
      if (latest) show(latest);
    } catch {
      setRefreshError("Could not refresh. Check your connection and try again.");
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchTotals, show]);

  useEffect(() => {
    // Background check: only offer the new numbers, never swap them in.
    const intervalId = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const latest = await fetchTotals();
        if (latest && JSON.stringify(latest) !== shownRef.current) setNewerTotals(latest);
      } catch {
        // Keep showing the current numbers; staff can still press Refresh now.
      }
    }, BACKGROUND_CHECK_MS);

    // Coming back to the page: staff were not looking, so update right away.
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshNow();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [fetchTotals, refreshNow]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <header className="mb-4 rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-6">
        <h1 className="text-3xl font-bold tracking-tight text-brand-green-dark">Kitchen totals</h1>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <label htmlFor="kitchen-date" className="block text-sm font-semibold text-[#143f31]">
              Day
            </label>
            <input
              id="kitchen-date"
              type="date"
              value={date}
              max={today}
              onChange={(event) => {
                const next = event.target.value;
                if (next && next <= today) router.push(`/staff/kitchen?date=${next}`);
              }}
              className="mt-1 min-h-11 rounded-xl border border-[#d8d0c3] bg-white px-3 text-base text-[#143f31]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-text-muted">
            <p role="status">{isRefreshing ? "Refreshing…" : `Last updated ${formatTime(updatedAt)}`}</p>
            <button
              type="button"
              onClick={() => void refreshNow()}
              disabled={isRefreshing}
              className="touch-feedback min-h-11 rounded-xl border border-border px-3 font-semibold text-brand-green hover:bg-surface-muted disabled:opacity-60"
            >
              Refresh now
            </button>
          </div>
        </div>
        {refreshError ? (
          <p role="alert" className="state-enter mt-2 text-sm text-brand-rust">
            {refreshError}
          </p>
        ) : null}
      </header>

      {newerTotals ? (
        <div
          role="status"
          className="state-enter mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f1e2a8] bg-[#fffbeb] px-4 py-2 text-sm text-[#875a16]"
        >
          <span>Totals have changed.</span>
          <button
            type="button"
            onClick={() => show(newerTotals)}
            className="touch-feedback min-h-11 font-bold underline underline-offset-4"
          >
            Show latest
          </button>
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        <SectionCard section={totals.wholeDay} emptyText="No paid orders on this day." />
        <div className="grid gap-5 md:grid-cols-2">
          {totals.batches.map((batch) => (
            <SectionCard key={batch.id} section={batch} emptyText={`No paid orders for ${batch.label} yet.`} />
          ))}
        </div>
      </div>
    </main>
  );
}
