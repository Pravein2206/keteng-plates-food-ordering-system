// GET /api/staff/orders?date=YYYY-MM-DD[&status=...]
// Used by the order queue to check in the background whether anything changed.
// It returns only a fingerprint (order ids and states), never customer details:
// the page itself reloads the full list when staff press "Show latest".
import { isDateString } from "@/lib/malaysia-day";
import { isPaymentStatus } from "@/lib/payment-receipt";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { getStaffOrders, ordersFingerprint, StaffOrdersLoadError } from "@/lib/staff-orders";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const date = params.get("date");
  const status = params.get("status");
  if (!isDateString(date)) {
    return Response.json({ error: "Choose a valid date." }, { status: 400, headers: noStore });
  }
  if (status !== null && !isPaymentStatus(status)) {
    return Response.json({ error: "Choose a valid payment status." }, { status: 400, headers: noStore });
  }

  try {
    const orders = await getStaffOrders(await createClient(), { date, status: status ?? undefined });
    if (!orders) {
      return Response.json({ error: "Please sign in as staff again." }, { status: 401, headers: noStore });
    }
    return Response.json({ fingerprint: ordersFingerprint(orders) }, { headers: noStore });
  } catch (error) {
    if (error instanceof StaffOrdersLoadError || error instanceof SupabaseConfigError) {
      return Response.json({ error: "Could not load the orders." }, { status: 503, headers: noStore });
    }
    throw error;
  }
}
