import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { buildDayReport, buildPeriodReport, resolveSalesPeriod, type SalesOrderRow } from "@/lib/sales-report";
import { chartMaximum } from "./SalesBarChart";
import { SalesDashboard } from "./SalesDashboard";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const today = "2026-12-28";
const base: SalesOrderRow = {
  id: 1,
  reference: "KP-TEST-PAID",
  created_at: "2026-12-28T04:30:00Z",
  delivery_batch_id: "lunch-1",
  delivery_batch_label: "Lunch 1",
  payment_status: "verified",
  fulfillment_status: "out_for_delivery",
  total_sen: 1700,
  order_items: [{ menu_item_id: 1, item_code: "T1", item_name: "Test Rice", quantity: 1, line_total_sen: 1500 }],
};
const orders = [base, { ...base, id: 2, reference: "KP-TEST-WAIT", payment_status: "pending_review" as const }];

function renderDay(rows: SalesOrderRow[]) {
  render(
    <SalesDashboard
      period={resolveSalesPeriod("day", undefined, today)}
      report={buildDayReport(rows, [{ id: "lunch-1", label: "Lunch 1" }])}
      orders={rows}
      today={today}
      loadedAt="2026-12-28T05:00:00Z"
    />,
  );
}

describe("SalesDashboard", () => {
  test.each(["delivering", "delivered", "received_by_customer"] as const)("shows delivery progress for %s", status => {
    renderDay([{ ...base, reference: "0001", fulfillment_status: status }]);
    const list = screen.getByRole("region", { name: "Orders (1)" });
    expect(within(list).getByText("0001")).toBeDefined();
    expect(list.textContent).toContain(status === "delivering" ? "Delivering" : "Delivered");
  });

  test("shows the day's sales and says which orders do not count", () => {
    renderDay(orders);
    expect(screen.getByText("Total sales").nextElementSibling?.textContent).toBe("RM17.00");
    expect(screen.getByText("Includes RM2.00 delivery")).toBeDefined();
    const list = screen.getByRole("region", { name: "Orders (2)" });
    expect(within(list).getAllByText("Not counted in sales")).toHaveLength(1);
    expect(within(list).getByText(/12:30.*Lunch 1.*Delivering/i)).toBeDefined();
    expect(screen.getByRole("link", { name: "Check payments" }).getAttribute("href")).toBe(
      "/staff/orders?date=2026-12-28&status=pending_review",
    );
  });

  test("an empty day says so and still shows zero sales", () => {
    renderDay([]);
    expect(screen.getByText("No orders on this day.")).toBeDefined();
    expect(screen.getByText("Total sales").nextElementSibling?.textContent).toBe("RM0.00");
  });

  test("tabs and the date picker change the period; future dates are ignored", () => {
    renderDay(orders);
    expect(screen.getByRole("link", { name: "Monthly" }).getAttribute("href")).toBe("/staff/sales?view=month&period=2026-12");
    const picker = screen.getByLabelText("Choose a day");
    fireEvent.change(picker, { target: { value: "2026-12-29" } });
    expect(push).not.toHaveBeenCalled();
    fireEvent.change(picker, { target: { value: "2026-12-20" } });
    expect(push).toHaveBeenCalledWith("/staff/sales?view=day&period=2026-12-20");
  });

  test("a month links each day with sales to its daily report", () => {
    const period = resolveSalesPeriod("month", "2026-12", today);
    const report = buildPeriodReport(period, {
      periods: [{ period: "2026-12-09", paid_orders: 1, sales_sen: 1700 }],
      statuses: { verified: 1 },
      food_sen: 1500,
      top_items: [{ name: "Test Rice", quantity: 1 }],
    });
    render(<SalesDashboard period={period} report={report} orders={[]} today={today} loadedAt="2026-12-28T05:00:00Z" />);
    const list = screen.getByRole("region", { name: "Each day" });
    expect(within(list).getAllByRole("link")).toHaveLength(1);
    expect(within(list).getByRole("link").getAttribute("href")).toBe("/staff/sales?view=day&period=2026-12-09");
  });

  test("the chart scale is a round number above the highest bar", () => {
    expect(chartMaximum(0)).toBe(4_000);
    for (const highest of [1, 1700, 43_210, 1_234_567]) {
      expect(chartMaximum(highest)).toBeGreaterThanOrEqual(highest);
    }
    expect(chartMaximum(43_210)).toBe(60_000);
    // About RM87,000 in a month must not be drawn on an RM200,000 scale.
    expect(chartMaximum(8_700_000)).toBe(10_000_000);
  });
});
