import { describe, expect, test } from "vitest";
import {
  buildDayReport,
  buildPeriodReport,
  keyForView,
  resolveSalesPeriod,
  type SalesOrderRow,
} from "./sales-report";

const today = "2026-12-28";
const order = (id: number, overrides: Partial<SalesOrderRow> = {}): SalesOrderRow => ({
  id,
  reference: `KP-TEST-${id}`,
  created_at: "2026-12-28T04:00:00Z",
  delivery_batch_id: "lunch-1",
  delivery_batch_label: "Lunch 1",
  payment_status: "verified",
  fulfillment_status: "not_started",
  total_sen: 1700,
  order_items: [{ menu_item_id: 1, item_code: "T1", item_name: "Test Rice", quantity: 1, line_total_sen: 1500 }],
  ...overrides,
});
const batches = [
  { id: "lunch-1", label: "Lunch 1" },
  { id: "lunch-2", label: "Lunch 2" },
];

describe("resolveSalesPeriod", () => {
  test("opens on today, from Malaysia midnight up to the next midnight", () => {
    expect(resolveSalesPeriod(undefined, undefined, today)).toMatchObject({
      view: "day",
      key: today,
      start: "2026-12-27T16:00:00.000Z",
      end: "2026-12-28T16:00:00.000Z",
      previous: "2026-12-27",
      next: null,
      isCurrent: true,
    });
  });

  test("16:00 UTC starts the next Malaysia day", () => {
    const day9 = resolveSalesPeriod("day", "2026-12-09", today);
    const day10 = resolveSalesPeriod("day", "2026-12-10", today);
    expect(day9.end).toBe("2026-12-09T16:00:00.000Z");
    expect(day10.start).toBe(day9.end);
  });

  test("months and years, including across the new year", () => {
    expect(resolveSalesPeriod("month", "2026-01", today)).toMatchObject({
      label: "January 2026",
      start: "2025-12-31T16:00:00.000Z",
      end: "2026-01-31T16:00:00.000Z",
      previous: "2025-12",
      next: "2026-02",
    });
    expect(resolveSalesPeriod("year", "2026", today)).toMatchObject({
      start: "2025-12-31T16:00:00.000Z",
      end: "2026-12-31T16:00:00.000Z",
      next: null,
    });
  });

  test.each([
    ["day", "2026-12-29"],
    ["day", "2026-02-30"],
    ["month", "2026-13"],
    ["month", "2027-01"],
    ["year", "abcd"],
    ["year", "0001"],
  ])("%s %s falls back to the current period", (view, key) => {
    expect(resolveSalesPeriod(view, key, today).isCurrent).toBe(true);
  });

  test("changing view stays near the dates on screen", () => {
    expect(keyForView(resolveSalesPeriod("day", "2026-11-05", today), "month", today)).toBe("2026-11");
    expect(keyForView(resolveSalesPeriod("month", "2026-11", today), "day", today)).toBe("2026-11-01");
    expect(keyForView(resolveSalesPeriod("year", "2026", today), "day", today)).toBe(today);
  });
});

describe("buildDayReport", () => {
  test("only verified orders count, with delivery included once per order", () => {
    const orders = [
      order(1),
      order(2, { delivery_batch_id: "lunch-2", delivery_batch_label: "Lunch 2", total_sen: 3200, order_items: [
        { menu_item_id: 1, item_code: "T1", item_name: "Test Rice", quantity: 2, line_total_sen: 3000 },
      ] }),
      order(3, { payment_status: "pending_review" }),
      order(4, { payment_status: "rejected" }),
      order(5, { payment_status: "awaiting_receipt" }),
    ];
    const report = buildDayReport(orders, batches);
    expect(report).toMatchObject({ salesSen: 4900, deliverySen: 400, paidOrders: 2 });
    expect(report.bars.map((bar) => bar.salesSen)).toEqual([1700, 3200]);
    expect(report.topItems).toEqual([{ name: "T1 Test Rice", quantity: 3 }]);
    const listed = orders.filter((row) => row.payment_status === "verified");
    expect(listed.reduce((sum, row) => sum + row.total_sen, 0)).toBe(report.salesSen);
  });

  test("an empty day is zero", () => {
    expect(buildDayReport([], batches)).toMatchObject({ salesSen: 0, deliverySen: 0, paidOrders: 0, topItems: [] });
  });
});

describe("buildPeriodReport", () => {
  test("fills days without sales and adds up the month", () => {
    const report = buildPeriodReport(resolveSalesPeriod("month", "2026-02", today), {
      periods: [
        { period: "2026-02-01", paid_orders: 1, sales_sen: 1700 },
        { period: "2026-02-28", paid_orders: 2, sales_sen: 3400 },
      ],
      statuses: { verified: 3, rejected: 1 },
      food_sen: 4500,
      top_items: [],
    });
    expect(report.bars).toHaveLength(28);
    expect(report).toMatchObject({ salesSen: 5100, deliverySen: 600, paidOrders: 3 });
    expect(report.statusCounts).toEqual({ awaiting_receipt: 0, pending_review: 0, verified: 3, rejected: 1 });
  });

  test("a year has twelve months", () => {
    const report = buildPeriodReport(resolveSalesPeriod("year", "2026", today), {
      periods: [],
      statuses: {},
      food_sen: 0,
      top_items: [],
    });
    expect(report.bars.map((bar) => bar.key)).toHaveLength(12);
    expect(report.salesSen).toBe(0);
  });
});
