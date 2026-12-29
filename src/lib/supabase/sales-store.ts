// Loads the sales report. Staff only: Row Level Security protects the orders,
// and we check the role first.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDeliveryBatches } from "@/lib/delivery-batch-store";
import {
  buildDayReport,
  buildPeriodReport,
  type SalesOrderRow,
  type SalesPeriod,
  type SalesReport,
  type SalesTotalsRow,
} from "@/lib/sales-report";
import { isStaffUser } from "@/lib/staff-orders";

// Supabase returns at most 1,000 rows at a time, so a very busy day is read in parts.
const PAGE_SIZE = 1000;

export class SalesLoadError extends Error {
  constructor() {
    super("Could not load the sales report.");
    this.name = "SalesLoadError";
  }
}

async function getDayOrders(client: SupabaseClient, period: SalesPeriod): Promise<SalesOrderRow[]> {
  const orders: SalesOrderRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from("orders")
      .select(
        "id, reference, created_at, delivery_batch_id, delivery_batch_label, payment_status, fulfillment_status, total_sen, order_items (menu_item_id, item_code, item_name, quantity, line_total_sen)",
      )
      .gte("created_at", period.start)
      .lt("created_at", period.end)
      .order("id", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new SalesLoadError();
    orders.push(...((data ?? []) as SalesOrderRow[]));
    if ((data ?? []).length < PAGE_SIZE) return orders;
  }
}

// `orders` is only filled for a single day. Returns null when the user is not signed-in staff.
export async function getSalesReport(
  client: SupabaseClient,
  period: SalesPeriod,
): Promise<{ report: SalesReport; orders: SalesOrderRow[] } | null> {
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !isStaffUser(auth.user)) return null;

  if (period.view === "day") {
    const [orders, batches] = await Promise.all([getDayOrders(client, period), getDeliveryBatches(client)]);
    return { report: buildDayReport(orders, batches), orders };
  }

  const { data, error } = await client.rpc("get_staff_sales_totals", {
    p_start: period.start,
    p_end: period.end,
    p_group_by: period.view === "month" ? "day" : "month",
  });
  if (error || !data) throw new SalesLoadError();
  return { report: buildPeriodReport(period, data as SalesTotalsRow), orders: [] };
}
