// GET /api/staff/kitchen?date=YYYY-MM-DD
// Kitchen totals for one Malaysian day. Used by the kitchen page to check for
// changes in the background and to refresh without reloading the page.
import { isDateString } from "@/lib/malaysia-day";
import { getKitchenTotals, KitchenLoadError } from "@/lib/supabase/kitchen-store";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  if (!isDateString(date)) {
    return Response.json({ error: "Choose a valid date." }, { status: 400, headers: noStore });
  }

  try {
    const totals = await getKitchenTotals(await createClient(), date);
    if (!totals) {
      return Response.json({ error: "Please sign in as staff again." }, { status: 401, headers: noStore });
    }
    return Response.json({ totals }, { headers: noStore });
  } catch (error) {
    if (error instanceof KitchenLoadError || error instanceof SupabaseConfigError) {
      return Response.json({ error: "Could not load the kitchen totals." }, { status: 503, headers: noStore });
    }
    throw error;
  }
}
