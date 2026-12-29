import type { SupabaseClient } from "@supabase/supabase-js";
import { groupDispatchOrders, type DispatchOrder, type DispatchRider } from "@/lib/dispatch";
import { isStaffUser } from "@/lib/staff-orders";

export async function getStaffDispatch(client: SupabaseClient, date: string) {
  const { data, error } = await client.auth.getUser();
  if (error || !isStaffUser(data.user)) return null;

  const result = await client.rpc("get_staff_dispatch", { p_date: date });
  if (result.error?.code === "42501") return null;
  if (result.error || !Array.isArray(result.data?.orders) || !Array.isArray(result.data?.riders)) {
    throw new Error("Could not load dispatch.");
  }
  const { orders, riders } = result.data as { orders: DispatchOrder[]; riders: DispatchRider[] };
  return { batches: groupDispatchOrders(orders, date), riders };
}
