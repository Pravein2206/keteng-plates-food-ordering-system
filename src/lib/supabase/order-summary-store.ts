// Loads one saved order for the PDF summary.
import type { SupabaseClient } from "@supabase/supabase-js";
import { toOrderSummary, type OrderSummary } from "@/lib/order-summary";

export class OrderSummaryLoadError extends Error {
  constructor() {
    super("Could not prepare the order PDF. Please try again.");
    this.name = "OrderSummaryLoadError";
  }
}

// Customer copy: needs the secret token saved on their phone. Null means "no match".
export async function getCustomerOrderSummary(
  client: SupabaseClient,
  reference: string,
  customerAccessToken: string,
): Promise<OrderSummary | null> {
  const { data, error } = await client.rpc("get_customer_order_summary", {
    p_order_reference: reference,
    p_customer_access_token: customerAccessToken,
  });
  if (error) throw new OrderSummaryLoadError();
  if (data === null) return null;
  const summary = toOrderSummary(data);
  if (!summary) throw new OrderSummaryLoadError();
  return summary;
}

// Staff copy: Row Level Security only returns orders to signed-in staff.
export async function getStaffOrderSummary(client: SupabaseClient, orderId: number): Promise<OrderSummary | null> {
  const { data, error } = await client
    .from("orders")
    .select(
      "reference, created_at, customer_full_name, phone_number, delivery_address, delivery_batch_label, payment_status, payment_reference, reviewed_at, total_sen, order_items (item_code, item_name, unit_price_sen, quantity, line_total_sen)",
    )
    .eq("id", orderId)
    .order("id", { referencedTable: "order_items" })
    .maybeSingle();
  if (error) throw new OrderSummaryLoadError();
  if (!data) return null;
  const summary = toOrderSummary(data);
  if (!summary) throw new OrderSummaryLoadError();
  return summary;
}
