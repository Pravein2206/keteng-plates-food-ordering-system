import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { OrderPdfButton } from "@/components/OrderPdfButton";
import { PaymentReviewPanel } from "@/components/PaymentReviewPanel";
import { OrderFulfillmentPanel } from "@/components/OrderFulfillmentPanel";
import { StaffOrdersToolbar } from "@/components/StaffOrdersToolbar";
import { staffOrdersHref } from "@/lib/staff-orders-href";
import { isDateString, malaysiaDateOf } from "@/lib/malaysia-day";
import { formatRinggit } from "@/lib/money";
import { isPaymentStatus, PAYMENT_STATUS_LABELS, PAYMENT_STATUSES, type PaymentStatus } from "@/lib/payment-receipt";
import { getStaffOrders, ordersFingerprint } from "@/lib/staff-orders";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

// Light card colours so staff can scan the queue by payment status at a glance.
const cardColours: Record<PaymentStatus, string> = {
  awaiting_receipt: "border-[#cfe0ef] bg-[#f1f7fc]",
  pending_review: "border-[#f1e2a8] bg-[#fffbeb]",
  verified: "border-[#c6e2cf] bg-[#f0f8f2]",
  rejected: "border-[#f0cfc8] bg-[#fdf2f0]",
};

const filters:{ label: string; status?: PaymentStatus }[] = [
  { label: "All" },
  ...PAYMENT_STATUSES.map((status) => ({ label: PAYMENT_STATUS_LABELS[status], status })),
];

export default async function StaffOrdersPage({ searchParams }: PageProps<"/staff/orders">) {
  const { status: requestedStatus, date: requestedDate } = await searchParams;
  const status = isPaymentStatus(requestedStatus) ? requestedStatus : undefined;
  // Wait for the real request before reading the clock, so "today" is never cached.
  await connection();
  const now = new Date();
  const today = malaysiaDateOf(now);
  // Days after today have no orders (same-day orders only), so show today instead.
  const date = isDateString(requestedDate) && requestedDate <= today ? requestedDate : today;

  const client = await createClient();
  const orders = await getStaffOrders(client, { date, status });
  if (orders === null) redirect("/staff/login");

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <header className="mb-4 rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-6">
        <h1 className="text-3xl font-bold tracking-tight text-brand-green-dark">Orders</h1>
        <StaffOrdersToolbar
          key={now.toISOString()}
          date={date}
          today={today}
          status={status}
          fingerprint={ordersFingerprint(orders)}
          loadedAt={now.toISOString()}
        />
      </header>

      <nav aria-label="Filter by payment status" className="mb-4">
        <ul className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const isActive = filter.status === status;
            return (
              <li key={filter.label} className="shrink-0">
                <Link
                  href={staffOrdersHref(date, today, filter.status)}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
                    isActive
                      ? "border-[#1d5b45] bg-[#1d5b45] text-white"
                      : "border-[#d8d0c3] bg-white text-[#496257] hover:bg-[#f3efe7]"
                  }`}
                >
                  {filter.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#d8d0c3] bg-white px-4 py-10 text-center text-[#627269]">
          {status
            ? `No orders with status “${PAYMENT_STATUS_LABELS[status]}” on this day.`
            : "No orders on this day."}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {orders.map((order) => (
            <li
              key={order.id}
              className={`rounded-3xl border p-4 shadow-card sm:p-6 ${cardColours[order.payment_status]}`}
            >
              <article aria-labelledby={`order-${order.id}`}>
                <header className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 id={`order-${order.id}`} className="wrap-anywhere text-lg font-semibold">
                      {order.reference}
                    </h2>
                    <p className="text-sm text-[#627269]">
                      {new Date(order.created_at).toLocaleString("en-MY", {
                        timeZone: "Asia/Kuala_Lumpur",
                      })}
                    </p>
                  </div>
                  <p className="font-bold tabular-nums text-[#1d5b45]">{formatRinggit(order.total_sen)}</p>
                </header>
                <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-xl bg-white/70 p-3">
                    <dt className="text-xs font-bold uppercase tracking-wider text-[#627269]">Customer</dt>
                    <dd>{order.customer_full_name}</dd>
                  </div>
                  <div className="rounded-xl bg-white/70 p-3">
                    <dt className="text-xs font-bold uppercase tracking-wider text-[#627269]">Phone</dt>
                    <dd>{order.phone_number}</dd>
                  </div>
                  <div className="rounded-xl bg-white/70 p-3">
                    <dt className="text-xs font-bold uppercase tracking-wider text-[#627269]">Delivery batch</dt>
                    <dd>{order.delivery_batch_label}</dd>
                  </div>
                  <div className="rounded-xl bg-white/70 p-3">
                    <dt className="text-xs font-bold uppercase tracking-wider text-[#627269]">Delivery address</dt>
                    <dd className="break-words">{order.delivery_address}</dd>
                  </div>
                </dl>
                <ul className="mt-4 border-t border-black/10 pt-3 text-sm">
                  {order.order_items.map((item) => (
                    <li
                      key={item.item_code}
                      className="flex justify-between gap-3 py-1"
                    >
                      <span>
                        {item.item_code} {item.item_name} × {item.quantity}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatRinggit(item.line_total_sen)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3">
                  <OrderPdfButton
                    orderId={order.id}
                    reference={order.reference}
                    className="touch-feedback min-h-11 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-brand-green hover:bg-surface-muted disabled:cursor-wait disabled:opacity-60"
                  />
                </div>
                <div className="mt-4 grid items-start gap-3 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
                  <PaymentReviewPanel
                    order={{
                      id: order.id,
                      reference: order.reference,
                      totalSen: order.total_sen,
                      phoneNumber: order.phone_number,
                      paymentStatus: order.payment_status,
                      fulfillmentStatus: order.fulfillment_status,
                      paymentReference: order.payment_reference,
                      rejectionReason: order.rejection_reason,
                      rejectionNote: order.rejection_note,
                      customerMessagedAt: order.customer_messaged_at,
                    }}
                  />
                  {order.fulfillment_status ? (
                    <OrderFulfillmentPanel
                      key={order.fulfillment_status}
                      orderId={order.id}
                      paymentStatus={order.payment_status}
                      fulfillmentStatus={order.fulfillment_status}
                    />
                  ) : null}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
