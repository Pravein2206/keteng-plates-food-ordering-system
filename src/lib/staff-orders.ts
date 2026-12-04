import type { SupabaseClient, User } from "@supabase/supabase-js";
import { malaysiaDayRange } from "@/lib/malaysia-day";
import type { PaymentStatus, RejectionReason } from "@/lib/payment-receipt";

export function isStaffUser(user: User | null): user is User {
  return user?.app_metadata?.role === "staff";
}

// Order ids in URLs come from the browser: accept only positive whole numbers.
export function parseOrderId(value: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export type StaffOrderItem = {
  item_code: string;
  item_name: string;
  unit_price_sen: number;
  quantity: number;
  line_total_sen: number;
};

export type StaffOrder = {
  id: number;
  reference: string;
  customer_full_name: string;
  phone_number: string;
  delivery_address: string;
  delivery_batch_id: string;
  delivery_batch_label: string;
  total_sen: number;
  created_at: string;
  payment_status: PaymentStatus;
  payment_reference: string | null;
  receipt_uploaded_at: string | null;
  reviewed_at: string | null;
  rejection_reason: RejectionReason | null;
  rejection_note: string | null;
  customer_messaged_at: string | null;
  order_items: StaffOrderItem[];
};

export class StaffOrdersLoadError extends Error {
  constructor() {
    super("Could not load the staff order queue.");
    this.name = "StaffOrdersLoadError";
  }
}

export type StaffOrderFilter = {
  // Malaysian day, "YYYY-MM-DD". Leave out to get every day.
  date?: string;
  status?: PaymentStatus;
};

// Returns null when the user is not signed-in staff. Newest orders come first.
export async function getStaffOrders(
  client: SupabaseClient,
  { date, status }: StaffOrderFilter = {},
): Promise<StaffOrder[] | null> {
  const { data, error } = await client.auth.getUser();
  if (error || !isStaffUser(data.user)) return null;

  let query = client
    .from("orders")
    .select(
      "id, reference, customer_full_name, phone_number, delivery_address, delivery_batch_id, delivery_batch_label, total_sen, created_at, payment_status, payment_reference, receipt_uploaded_at, reviewed_at, rejection_reason, rejection_note, customer_messaged_at, order_items (item_code, item_name, unit_price_sen, quantity, line_total_sen)",
    )
    .order("created_at", { ascending: false });
  if (date) {
    const { start, end } = malaysiaDayRange(date);
    query = query.gte("created_at", start).lt("created_at", end);
  }
  if (status) query = query.eq("payment_status", status);

  const { data: orders, error: ordersError } = await query;
  if (ordersError) throw new StaffOrdersLoadError();
  return (orders ?? []) as StaffOrder[];
}

// A short summary of what the queue shows (which orders, in which state).
// The background check compares these instead of sending customer details again.
export function ordersFingerprint(orders: StaffOrder[]): string {
  return orders
    .map((order) => `${order.id}:${order.payment_status}:${order.reviewed_at ?? ""}:${order.customer_messaged_at ?? ""}`)
    .join("|");
}
