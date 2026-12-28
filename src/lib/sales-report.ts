// Sales report rules: which period is shown, and how the totals are added up.
// Only verified (paid) orders count as sales. All dates are Malaysia dates.
import type { FulfillmentStatus } from "./order-tracking";
import { isDateString, malaysiaDayRange } from "./malaysia-day";
import { PAYMENT_STATUSES, type PaymentStatus } from "./payment-receipt";

export const SALES_VIEWS = ["day", "month", "year"] as const;
export type SalesView = (typeof SALES_VIEWS)[number];

export type SalesPeriod = {
  view: SalesView;
  // "2026-12-28", "2026-12" or "2026".
  key: string;
  label: string;
  // First moment of the period, and first moment after it (UTC).
  start: string;
  end: string;
  previous: string;
  // Null when the next period is in the future.
  next: string | null;
  isCurrent: boolean;
};

const KEY_LENGTH: Record<SalesView, number> = { day: 10, month: 7, year: 4 };
const FIRST_YEAR = 2020;

export const periodKey = (view: SalesView, date: string) => date.slice(0, KEY_LENGTH[view]);
const firstDay = (key: string) => `${key}-01-01`.slice(0, 10);

function shift(view: SalesView, key: string, steps: number): string {
  const date = new Date(`${firstDay(key)}T00:00:00.000Z`);
  if (view === "day") date.setUTCDate(date.getUTCDate() + steps);
  if (view === "month") date.setUTCMonth(date.getUTCMonth() + steps);
  if (view === "year") date.setUTCFullYear(date.getUTCFullYear() + steps);
  return periodKey(view, date.toISOString());
}

const LABEL_FORMATS: Record<SalesView, Intl.DateTimeFormatOptions> = {
  day: { weekday: "short", day: "numeric", month: "short", year: "numeric" },
  month: { month: "long", year: "numeric" },
  year: { year: "numeric" },
};

export function periodLabel(view: SalesView, key: string): string {
  return new Date(`${firstDay(key)}T00:00:00.000Z`).toLocaleDateString("en-GB", {
    ...LABEL_FORMATS[view],
    timeZone: "UTC",
  });
}

// Reads the page address. Anything invalid or in the future falls back to today.
export function resolveSalesPeriod(view: unknown, key: unknown, today: string): SalesPeriod {
  const safeView = SALES_VIEWS.find((option) => option === view) ?? "day";
  const currentKey = periodKey(safeView, today);
  const isValid =
    typeof key === "string" &&
    key.length === KEY_LENGTH[safeView] &&
    isDateString(firstDay(key)) &&
    Number(key.slice(0, 4)) >= FIRST_YEAR &&
    key <= currentKey;
  const safeKey = isValid ? key : currentKey;
  const next = shift(safeView, safeKey, 1);
  return {
    view: safeView,
    key: safeKey,
    label: periodLabel(safeView, safeKey),
    start: malaysiaDayRange(firstDay(safeKey)).start,
    end: malaysiaDayRange(firstDay(next)).start,
    previous: shift(safeView, safeKey, -1),
    next: next <= currentKey ? next : null,
    isCurrent: safeKey === currentKey,
  };
}

export function salesHref(view: SalesView, key?: string): string {
  return key ? `/staff/sales?view=${view}&period=${key}` : `/staff/sales?view=${view}`;
}

// Switching between Daily / Monthly / Yearly stays near the dates being viewed.
export function keyForView(period: SalesPeriod, view: SalesView, today: string): string {
  return today.startsWith(period.key) ? periodKey(view, today) : periodKey(view, firstDay(period.key));
}

// --- Totals ---------------------------------------------------------------------

export type SalesBar = { key: string; label: string; paidOrders: number; salesSen: number };

export type SalesReport = {
  salesSen: number;
  deliverySen: number;
  paidOrders: number;
  statusCounts: Record<PaymentStatus, number>;
  bars: SalesBar[];
  // Names start with the menu code: "Ayam Cheesy" is both a set (M2) and an add-on (MY2).
  topItems: { name: string; quantity: number }[];
};

export type SalesOrderRow = {
  id: number;
  reference: string;
  created_at: string;
  delivery_batch_id: string;
  delivery_batch_label: string;
  payment_status: PaymentStatus;
  fulfillment_status: FulfillmentStatus;
  total_sen: number;
  order_items: { menu_item_id: number; item_code: string; item_name: string; quantity: number; line_total_sen: number }[];
};

const emptyCounts = (): Record<PaymentStatus, number> => ({
  awaiting_receipt: 0,
  pending_review: 0,
  verified: 0,
  rejected: 0,
});

// One day: worked out from the same orders the page lists, so they always agree.
export function buildDayReport(orders: SalesOrderRow[], batches: { id: string; label: string }[]): SalesReport {
  const statusCounts = emptyCounts();
  const bars = new Map<string, SalesBar>(
    batches.map(({ id, label }) => [id, { key: id, label, paidOrders: 0, salesSen: 0 }]),
  );
  const items = new Map<number, { name: string; quantity: number }>();
  let salesSen = 0;
  let foodSen = 0;

  for (const order of orders) {
    statusCounts[order.payment_status] += 1;
    if (order.payment_status !== "verified") continue;

    salesSen += order.total_sen;
    const bar = bars.get(order.delivery_batch_id) ?? {
      key: order.delivery_batch_id,
      label: order.delivery_batch_label,
      paidOrders: 0,
      salesSen: 0,
    };
    bar.paidOrders += 1;
    bar.salesSen += order.total_sen;
    bars.set(bar.key, bar);

    for (const line of order.order_items) {
      foodSen += line.line_total_sen;
      const item = items.get(line.menu_item_id) ?? { name: `${line.item_code} ${line.item_name}`, quantity: 0 };
      item.quantity += line.quantity;
      items.set(line.menu_item_id, item);
    }
  }

  return {
    salesSen,
    deliverySen: salesSen - foodSen,
    paidOrders: statusCounts.verified,
    statusCounts,
    bars: [...bars.values()],
    topItems: [...items.values()]
      .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
      .slice(0, 5),
  };
}

// What the database returns for a month or year (0010_order_reports.sql).
export type SalesTotalsRow = {
  periods: { period: string; paid_orders: number; sales_sen: number }[];
  statuses: Partial<Record<PaymentStatus, number>>;
  food_sen: number;
  top_items: { name: string; quantity: number }[];
};

// Month or year: fills in the days or months without sales, so the chart has no gaps.
export function buildPeriodReport(period: SalesPeriod, totals: SalesTotalsRow): SalesReport {
  const barView: SalesView = period.view === "year" ? "month" : "day";
  const found = new Map(totals.periods.map((row) => [row.period, row]));
  const bars: SalesBar[] = [];
  for (let key = periodKey(barView, firstDay(period.key)); key.startsWith(period.key); key = shift(barView, key, 1)) {
    const row = found.get(key);
    bars.push({
      key,
      label: periodLabel(barView, key),
      paidOrders: row?.paid_orders ?? 0,
      salesSen: row?.sales_sen ?? 0,
    });
  }

  const salesSen = bars.reduce((sum, bar) => sum + bar.salesSen, 0);
  const statusCounts = emptyCounts();
  for (const status of PAYMENT_STATUSES) statusCounts[status] = totals.statuses[status] ?? 0;
  return {
    salesSen,
    deliverySen: salesSen - totals.food_sen,
    paidOrders: bars.reduce((sum, bar) => sum + bar.paidOrders, 0),
    statusCounts,
    bars,
    topItems: totals.top_items,
  };
}
