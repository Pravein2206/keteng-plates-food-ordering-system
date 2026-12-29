"use client";

// Daily / Monthly / Yearly tabs, previous and next arrows, a date picker, and refresh.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { keyForView, periodKey, salesHref, type SalesPeriod, type SalesView } from "@/lib/sales-report";

const TABS: { view: SalesView; label: string; current: string }[] = [
  { view: "day", label: "Daily", current: "Today" },
  { view: "month", label: "Monthly", current: "This month" },
  { view: "year", label: "Yearly", current: "This year" },
];

const arrowClass =
  "touch-feedback inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-white text-xl text-brand-green hover:bg-surface-muted";
const pickerClass = "min-h-11 rounded-xl border border-border bg-white px-3 text-base text-brand-green-dark";

export function SalesPeriodPicker({
  period,
  today,
  loadedAt,
}: {
  period: SalesPeriod;
  today: string;
  loadedAt: string;
}) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const tab = TABS.find(({ view }) => view === period.view) ?? TABS[0];
  const maximum = periodKey(period.view, today);
  const open = (key: string) => {
    if (key && key <= maximum) router.push(salesHref(period.view, key));
  };
  const years = Array.from({ length: Number(maximum.slice(0, 4)) - 2025 }, (_, index) => String(2026 + index)).reverse();
  if (period.view === "year" && !years.includes(period.key)) years.push(period.key);
  const updated = new Date(loadedAt).toLocaleTimeString("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div className="mt-4 flex flex-col gap-3">
      <nav aria-label="Sales period" className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-muted p-1 sm:max-w-md">
        {TABS.map(({ view, label }) => (
          <Link
            key={view}
            href={salesHref(view, keyForView(period, view, today))}
            aria-current={view === period.view ? "page" : undefined}
            className={`touch-feedback flex min-h-11 items-center justify-center rounded-xl text-sm font-bold ${
              view === period.view ? "bg-brand-green text-white" : "text-text-muted hover:bg-white"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={salesHref(period.view, period.previous)} aria-label={`Previous ${period.view}`} className={arrowClass}>
          ‹
        </Link>
        <label className="min-w-0">
          <span className="sr-only">Choose a {period.view}</span>
          {period.view === "year" ? (
            <select value={period.key} onChange={(event) => open(event.target.value)} className={pickerClass}>
              {years.map((year) => (
                <option key={year}>{year}</option>
              ))}
            </select>
          ) : (
            <input
              type={period.view === "day" ? "date" : "month"}
              value={period.key}
              max={maximum}
              onChange={(event) => open(event.target.value)}
              className={pickerClass}
            />
          )}
        </label>
        {period.next ? (
          <Link href={salesHref(period.view, period.next)} aria-label={`Next ${period.view}`} className={arrowClass}>
            ›
          </Link>
        ) : null}
        {period.isCurrent ? null : (
          <Link
            href={salesHref(period.view)}
            className="touch-feedback inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-bold text-brand-green underline underline-offset-4"
          >
            {tab.current}
          </Link>
        )}
        <p className="ml-auto flex items-center gap-1 text-sm text-text-muted">
          <span role="status">{isRefreshing ? "Refreshing…" : `Updated ${updated}`}</span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => startRefresh(() => router.refresh())}
            className="touch-feedback min-h-11 rounded-xl px-2 font-semibold text-brand-green underline underline-offset-4 disabled:opacity-60"
          >
            Refresh
          </button>
        </p>
      </div>
    </div>
  );
}
