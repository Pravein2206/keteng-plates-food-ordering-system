// The sales dashboard: headline numbers first, then charts, then the details.
import Link from "next/link";
import type { ReactNode } from "react";
import { MALAYSIA_TIME_ZONE } from "@/lib/delivery-batches";
import { formatRinggitWithCommas } from "@/lib/money";
import { getFulfillmentStatusLabel } from "@/lib/order-tracking";
import { salesHref, type SalesOrderRow, type SalesPeriod, type SalesReport } from "@/lib/sales-report";
import { OrderStatusDonut } from "./OrderStatusDonut";
import { PaymentStatusBadge } from "./PaymentStatusBadge";
import { SalesBarChart } from "./SalesBarChart";
import { SalesPeriodPicker } from "./SalesPeriodPicker";

function Card({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-2xl border border-border bg-surface p-4 shadow-card sm:p-5">
      <h2 id={id} className="font-bold text-brand-green-dark">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Tile({ label, value, note, wide }: { label: string; value: string; note?: ReactNode; wide?: boolean }) {
  return (
    <div
      className={`min-w-0 rounded-2xl border border-border bg-surface p-4 text-center shadow-card ${
        // Full width on phones, so a large amount stays on one line.
        wide ? "col-span-2 lg:col-span-1" : ""
      }`}
    >
      <dt className="text-sm font-semibold text-text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-bold wrap-anywhere text-brand-green-dark sm:text-3xl">{value}</dd>
      {note ? <dd className="mt-1 text-xs text-text-muted">{note}</dd> : null}
    </div>
  );
}

function DayOrders({ orders }: { orders: SalesOrderRow[] }) {
  return (
    <ul className="mt-2 divide-y divide-border">
      {orders.map((order) => (
        <li key={order.id} className={`py-3 text-sm ${order.payment_status === "verified" ? "" : "text-text-muted"}`}>
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0">
              <span className="font-bold wrap-anywhere">{order.reference}</span>
              <span className="block text-text-muted">
                {new Date(order.created_at).toLocaleTimeString("en-MY", {
                  timeZone: MALAYSIA_TIME_ZONE,
                  hour: "numeric",
                  minute: "2-digit",
                })}{" "}
                · {order.delivery_batch_label}
                {order.payment_status === "verified" ? ` · ${getFulfillmentStatusLabel(order.fulfillment_status)}` : ""}
              </span>
            </p>
            <div className="shrink-0 text-right">
              <p className="mb-1 font-bold tabular-nums">{formatRinggitWithCommas(order.total_sen)}</p>
              <PaymentStatusBadge status={order.payment_status} />
            </div>
          </div>
          <p className="mt-1">
            {order.order_items.map((item) => `${item.item_code} ${item.item_name} × ${item.quantity}`).join(", ")}
          </p>
          {order.payment_status === "verified" ? null : <p className="mt-1 text-xs font-semibold">Not counted in sales</p>}
        </li>
      ))}
    </ul>
  );
}

export function SalesDashboard({
  period,
  report,
  orders,
  today,
  loadedAt,
}: {
  period: SalesPeriod;
  report: SalesReport;
  orders: SalesOrderRow[];
  today: string;
  loadedAt: string;
}) {
  const totalOrders = Object.values(report.statusCounts).reduce((sum, count) => sum + count, 0);
  const waiting = report.statusCounts.pending_review;
  const mostSold = Math.max(1, ...report.topItems.map((item) => item.quantity));
  const barView = period.view === "year" ? "month" : "day";
  const chartTitle = { day: "Sales by delivery batch", month: "Sales by day", year: "Sales by month" }[period.view];
  const periodsWithSales = report.bars.filter((bar) => bar.paidOrders > 0).reverse();

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight text-brand-green-dark">Sales</h1>
      <SalesPeriodPicker period={period} today={today} loadedAt={loadedAt} />

      <h2 className="mt-5 text-lg font-bold text-brand-green-dark">{period.label}</h2>
      <dl className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          wide
          label="Total sales"
          value={formatRinggitWithCommas(report.salesSen)}
          note={`Includes ${formatRinggitWithCommas(report.deliverySen)} delivery`}
        />
        <Tile label="Paid orders" value={String(report.paidOrders)} />
        <Tile
          label="Average order"
          value={report.paidOrders ? formatRinggitWithCommas(Math.round(report.salesSen / report.paidOrders)) : "–"}
        />
        <Tile
          wide
          label="Needs review"
          value={String(waiting)}
          note={
            waiting > 0 && period.view === "day" ? (
              <Link
                href={`/staff/orders?date=${period.key}&status=pending_review`}
                className="inline-flex min-h-11 items-center font-bold text-brand-green underline underline-offset-4"
              >
                Check payments
              </Link>
            ) : (
              "Not counted yet"
            )
          }
        />
      </dl>

      {totalOrders === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border bg-surface px-4 py-10 text-center text-text-muted">
          No orders {period.view === "day" ? "on" : "in"} this {period.view}.
        </p>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 lg:col-span-2">
            <Card id="sales-chart" title={chartTitle}>
              {period.view === "day" ? (
                <SalesBarChart bars={report.bars} shortLabel={(bar) => bar.label} />
              ) : (
                <SalesBarChart
                  bars={report.bars}
                  shortLabel={(bar, index) =>
                    period.view === "year"
                      ? bar.label.slice(0, 3)
                      : index === 0 || (index + 1) % 5 === 0
                        ? String(index + 1)
                        : ""
                  }
                  hrefFor={(bar) => (today.slice(0, bar.key.length) >= bar.key ? salesHref(barView, bar.key) : null)}
                />
              )}
            </Card>
          </div>

          <Card id="orders-by-status" title="All orders by payment">
            <OrderStatusDonut counts={report.statusCounts} />
          </Card>

          <Card id="best-sellers" title="Best sellers">
            {report.topItems.length === 0 ? (
              <p className="mt-3 text-sm text-text-muted">No paid orders yet.</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-3 text-sm">
                {report.topItems.map((item) => (
                  <li key={item.name}>
                    <div className="flex justify-between gap-3">
                      <span className="min-w-0">{item.name}</span>
                      <span className="shrink-0 font-bold tabular-nums">{item.quantity} sold</span>
                    </div>
                    <div aria-hidden="true" className="mt-1 h-2 rounded-r bg-surface-muted">
                      <div
                        className="h-full rounded-r bg-brand-green"
                        style={{ width: `${(item.quantity / mostSold) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <div className="min-w-0 lg:col-span-2">
            {period.view === "day" ? (
              <Card id="day-orders" title={`Orders (${orders.length})`}>
                <DayOrders orders={orders} />
              </Card>
            ) : (
              <Card id="period-totals" title={period.view === "month" ? "Each day" : "Each month"}>
                {periodsWithSales.length === 0 ? (
                  <p className="mt-3 text-sm text-text-muted">No paid orders yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-border">
                    {periodsWithSales.map((bar) => (
                      <li key={bar.key}>
                        <Link
                          href={salesHref(barView, bar.key)}
                          className="flex min-h-12 items-center justify-between gap-3 text-sm hover:bg-surface-muted"
                        >
                          <span>
                            <span className="font-semibold text-brand-green underline underline-offset-4">{bar.label}</span>
                            <span className="ml-2 text-text-muted">
                              {bar.paidOrders} paid
                            </span>
                          </span>
                          <span className="font-bold tabular-nums">{formatRinggitWithCommas(bar.salesSen)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
