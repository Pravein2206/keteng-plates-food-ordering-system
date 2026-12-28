// Bar chart for the sales report. Plain HTML, no chart library.
// Each bar shows its amount on hover or keyboard focus. In the monthly and yearly
// views, tapping a bar opens that day or month.
import Link from "next/link";
import { formatRinggitWithCommas } from "@/lib/money";
import type { SalesBar } from "@/lib/sales-report";

// A round number at or above the highest bar, in sen, that splits into 4 clean steps.
export function chartMaximum(highestSen: number): number {
  if (highestSen <= 0) return 4_000;
  const step = highestSen / 4;
  const size = 10 ** Math.floor(Math.log10(step));
  // Close steps, so the bars fill the chart. Whole ringgit only, so labels stay short.
  const niceStep = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
    .map((factor) => factor * size)
    .find((value) => value >= step && value % 100 === 0);
  return (niceStep ?? 100) * 4;
}

function axisLabel(sen: number, compact: boolean): string {
  const ringgit = sen / 100;
  if (ringgit === 0) return "RM0";
  if (compact) return `RM${(ringgit / 1000).toLocaleString("en-MY", { maximumFractionDigits: 1 })}k`;
  return `RM${ringgit.toLocaleString("en-MY")}`;
}

// From RM1,000 the label above a bar drops the sen, so labels do not run into each other.
// The exact amount is shown when a bar is tapped, hovered or focused.
function barLabel(sen: number): string {
  return sen < 100_000 ? formatRinggitWithCommas(sen) : `RM${Math.round(sen / 100).toLocaleString("en-MY")}`;
}

export function SalesBarChart({
  bars,
  shortLabel,
  hrefFor,
}: {
  bars: SalesBar[];
  // The text under a bar, or "" to leave it out when there is no room.
  shortLabel: (bar: SalesBar, index: number) => string;
  hrefFor?: (bar: SalesBar) => string | null;
}) {
  const highest = Math.max(0, ...bars.map((bar) => bar.salesSen));
  const maximum = chartMaximum(highest);
  const showAllValues = bars.length <= 4;
  const best = bars.findIndex((bar) => bar.salesSen === highest && highest > 0);

  return (
    <div className="mt-5 flex gap-2">
      <div aria-hidden="true" className="flex h-48 flex-col justify-between text-right text-xs text-text-muted tabular-nums">
        {[4, 3, 2, 1, 0].map((step) => (
          <span key={step} className="flex h-0 items-center justify-end">
            {axisLabel((maximum / 4) * step, maximum >= 1_000_000)}
          </span>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 flex h-48 flex-col justify-between">
          {[0, 1, 2, 3, 4].map((line) => (
            <span key={line} className="h-px bg-border" />
          ))}
        </div>
        <ul className="relative flex">
          {bars.map((bar, index) => {
            const href = hrefFor?.(bar) ?? null;
            const description = `${bar.label}: ${formatRinggitWithCommas(bar.salesSen)}, ${bar.paidOrders} paid ${
              bar.paidOrders === 1 ? "order" : "orders"
            }`;
            const height = (bar.salesSen / maximum) * 100;
            const tooltipSide =
              index < bars.length / 3 ? "left-0" : index >= (bars.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2";
            const content = (
              <>
                <span className="relative flex h-48 items-end justify-center px-px">
                  <span
                    className="block w-full max-w-6 rounded-t bg-brand-green group-hover:bg-brand-green-dark group-focus-visible:bg-brand-green-dark"
                    style={{ height: `${height}%`, minHeight: bar.salesSen > 0 ? 3 : 0 }}
                  />
                  {bar.salesSen > 0 && (showAllValues || index === best) ? (
                    <span
                      className={`absolute text-xs font-bold whitespace-nowrap text-foreground ${
                        // With many thin bars, keep the label inside the card at both ends.
                        showAllValues ? "" : tooltipSide
                      }`}
                      style={{ bottom: `calc(${height}% + 4px)` }}
                    >
                      {barLabel(bar.salesSen)}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`mt-2 block h-8 text-center text-xs leading-4 text-text-muted ${
                    // Twelve month names do not fit side by side on a phone: show every other one.
                    bars.length === 12 && index % 2 === 1 ? "max-sm:invisible" : ""
                  }`}
                >
                  {shortLabel(bar, index)}
                </span>
                <span
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-lg bg-brand-green-dark px-3 py-2 text-xs whitespace-nowrap text-white group-hover:block group-focus:block ${tooltipSide}`}
                >
                  <span className="block text-sm font-bold">{formatRinggitWithCommas(bar.salesSen)}</span>
                  {bar.label} · {bar.paidOrders} paid
                </span>
              </>
            );
            return (
              <li key={bar.key} className="relative min-w-0 flex-1">
                {href ? (
                  <Link href={href} aria-label={description} className="group block">
                    {content}
                  </Link>
                ) : (
                  <div role="img" tabIndex={0} aria-label={description} className="group block">
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
