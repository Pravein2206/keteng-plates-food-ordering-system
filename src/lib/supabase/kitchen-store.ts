// Loads one Malaysian day's orders and turns them into kitchen totals (US06).
// Staff only: orders are protected by Row Level Security, and we check the role first.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDeliveryBatches } from "@/lib/delivery-batch-store";
import { buildKitchenTotals, type KitchenMenuInfo, type KitchenOrderRow, type KitchenTotals } from "@/lib/kitchen-totals";
import { malaysiaDayRange } from "@/lib/malaysia-day";
import { allMenuItems, getMenu } from "@/lib/menu";
import { isStaffUser } from "@/lib/staff-orders";

export class KitchenLoadError extends Error {
  constructor() {
    super("Could not load the kitchen totals.");
    this.name = "KitchenLoadError";
  }
}

// Returns null when the user is not signed-in staff.
export async function getKitchenTotals(client: SupabaseClient, date: string): Promise<KitchenTotals | null> {
  const { data, error } = await client.auth.getUser();
  if (error || !isStaffUser(data.user)) return null;

  const { start, end } = malaysiaDayRange(date);
  try {
    const [ordersResult, batches, menu] = await Promise.all([
      client
        .from("orders")
        .select("delivery_batch_id, delivery_batch_label, payment_status, order_items (menu_item_id, item_name, quantity)")
        .in("payment_status", ["verified", "pending_review"])
        .gte("created_at", start)
        .lt("created_at", end),
      getDeliveryBatches(client),
      getMenu(client),
    ]);
    if (ordersResult.error) throw new KitchenLoadError();

    const menuInfo: KitchenMenuInfo = new Map(
      allMenuItems(menu).map((item, position) => [item.id, { kind: item.categoryKind, position }]),
    );
    return buildKitchenTotals((ordersResult.data ?? []) as KitchenOrderRow[], batches, menuInfo);
  } catch {
    throw new KitchenLoadError();
  }
}
