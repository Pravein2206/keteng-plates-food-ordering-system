"use client";

// Day picker, "Last updated · Refresh now" and the "New orders or changes" bar
// for the staff order queue.
// The list never changes by itself, so a reject reason staff are typing is never lost:
// - every minute (while the page is visible) we quietly check for changes
// - when staff come back to the tab we check straight away
// - if something changed, a bar offers "Show latest"
// The page passes a new `loadedAt` after each reload, which resets this component.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { PaymentStatus } from "@/lib/payment-receipt";

export const ORDERS_CHECK_MS = 60_000;

function formatTime(moment: string): string {
  return new Date(moment).toLocaleTimeString("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "numeric",
    minute: "2-digit",
  });
}

// Link to the queue for one day and (optionally) one payment status.
export function staffOrdersHref(date: string, today: string, status?: PaymentStatus): string {
  const params = new URLSearchParams();
  if (date !== today) params.set("date", date);
  if (status) params.set("status", status);
  const query = params.toString();
  return query ? `/staff/orders?${query}` : "/staff/orders";
}

export function StaffOrdersToolbar({
  date,
  today,
  status,
  fingerprint,
  loadedAt,
}: {
  date: string;
  today: string;
  status?: PaymentStatus;
  fingerprint: string;
  loadedAt: string;
}) {
  const router = useRouter();
  const [hasChanges, setHasChanges] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();
  const checking = useRef(false);

  const refresh = useCallback(() => {
    startRefresh(() => router.refresh());
  }, [router]);

  const checkForChanges = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const query = new URLSearchParams({ date });
      if (status) query.set("status", status);
      const response = await fetch(`/api/staff/orders?${query}`, { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/staff/login");
        return;
      }
      if (!response.ok) return; // Try again next time; staff can still press Refresh now.
      const body = (await response.json()) as { fingerprint: string };
      if (body.fingerprint !== fingerprint) setHasChanges(true);
    } catch {
      // Offline for a moment: keep showing the current list.
    } finally {
      checking.current = false;
    }
  }, [date, status, fingerprint, router]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void checkForChanges();
    }, ORDERS_CHECK_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void checkForChanges();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [checkForChanges]);

  return (
    <>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <label htmlFor="orders-date" className="block text-sm font-semibold text-[#143f31]">
            Day
          </label>
          <input
            id="orders-date"
            type="date"
            value={date}
            max={today}
            onChange={(event) => {
              const next = event.target.value;
              if (next && next <= today) router.push(staffOrdersHref(next, today, status));
            }}
            className="mt-1 min-h-11 rounded-xl border border-[#d8d0c3] bg-white px-3 text-base text-[#143f31]"
          />
        </div>
        <p className="text-sm text-[#819087]" role="status">
          {isRefreshing ? "Refreshing…" : `Last updated ${formatTime(loadedAt)}`} ·{" "}
          <button
            type="button"
            onClick={refresh}
            disabled={isRefreshing}
            className="min-h-11 underline underline-offset-4 hover:text-[#496257] disabled:opacity-60"
          >
            Refresh now
          </button>
        </p>
      </div>

      {hasChanges ? (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#f1e2a8] bg-[#fffbeb] px-4 py-2 text-sm text-[#875a16]"
        >
          <span>New orders or changes.</span>
          <button
            type="button"
            onClick={refresh}
            disabled={isRefreshing}
            className="min-h-11 font-bold underline underline-offset-4 disabled:opacity-60"
          >
            Show latest
          </button>
        </div>
      ) : null}
    </>
  );
}
