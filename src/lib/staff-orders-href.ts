import type { PaymentStatus } from "@/lib/payment-receipt";

// Link to the staff order queue for one day and (optionally) one payment status.
// Today is left out of the link, so "/staff/orders" always means today.
// Plain helper (not in a "use client" file) so both the server page and the
// browser toolbar can call it.
export function staffOrdersHref(date: string, today: string, status?: PaymentStatus): string {
  const params = new URLSearchParams();
  if (date !== today) params.set("date", date);
  if (status) params.set("status", status);
  const query = params.toString();
  return query ? `/staff/orders?${query}` : "/staff/orders";
}
