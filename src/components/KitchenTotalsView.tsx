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

function SectionCard({ section, emptyText, highlight }: { section: KitchenSection; emptyText: string; highlight?: boolean }) {
  return (
    <section
      aria-labelledby={`kitchen-${section.id}`}
      className={`rounded-3xl border p-5 sm:p-6 ${
        highlight ? "border-[#b9d8c3] bg-[#f0f8f2]" : "border-[#e6dfd3] bg-white"
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`kitchen-${section.id}`} className="text-xl font-bold text-[#143f31]">
          {section.label}
        </h2>
        <p className="text-sm text-[#627269]">
          {plural(section.verifiedOrders, "paid order")}
          {section.waitingOrders > 0 ? ` · ${section.waitingOrders} waiting` : ""}
        </p>
      </div>

      {section.groups.length === 0 ? (
        <p className="mt-3 text-[#627269]">{emptyText}</p>
      ) : (
        section.groups.map((group) => (
          <div key={group.kind} className="mt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#627269]">{group.label}</h3>
            <ul className="mt-1 divide-y divide-black/5">
              {group.items.map((item) => (
                <li key={item.menuItemId} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 text-base text-[#143f31]">{item.name}</span>
                  <span className="flex shrink-0 items-baseline gap-2">
                    {item.waiting > 0 ? (
                      <span className="text-sm text-[#819087]">+{item.waiting} waiting for payment check</span>
                    ) : null}
                    <span className="min-w-10 text-right text-3xl font-black tabular-nums text-[#143f31]">
                      {item.verified}
                    </span>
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
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
      <header className="mb-5 border-b border-[#e6dfd3] pb-5">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#e87932]">Kitchen</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#143f31]">Kitchen totals</h1>
        <p className="mt-2 text-sm text-[#627269]">
          Big numbers are paid (verified) orders. Grey numbers are still waiting for a payment check.
        </p>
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
          <p className="text-sm text-[#819087]" role="status">
            {isRefreshing ? "Refreshing…" : `Last updated ${formatTime(updatedAt)}`} ·{" "}
            <button
              type="button"
              onClick={() => void refreshNow()}
              disabled={isRefreshing}
              className="min-h-11 underline underline-offset-4 hover:text-[#496257] disabled:opacity-60"
            >
              Refresh now
            </button>
          </p>
        </div>
        {refreshError ? (
          <p role="alert" className="mt-2 text-sm text-[#a94816]">
            {refreshError}
          </p>
        ) : null}
      </header>

      {newerTotals ? (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f1e2a8] bg-[#fffbeb] px-4 py-2 text-sm text-[#875a16]"
        >
          <span>Totals have changed.</span>
          <button
            type="button"
            onClick={() => show(newerTotals)}
            className="min-h-11 font-bold underline underline-offset-4"
          >
            Show latest
          </button>
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        <SectionCard section={totals.wholeDay} emptyText="No paid orders on this day." highlight />
        <div className="grid gap-5 md:grid-cols-2">
          {totals.batches.map((batch) => (
            <SectionCard key={batch.id} section={batch} emptyText={`No paid orders for ${batch.label} yet.`} />
          ))}
        </div>
      </div>
    </main>
  );
}
