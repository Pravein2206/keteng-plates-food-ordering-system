import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KitchenTotalsView } from "@/components/KitchenTotalsView";
import { isDateString, malaysiaDateOf } from "@/lib/malaysia-day";
import { getKitchenTotals } from "@/lib/supabase/kitchen-store";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Kitchen totals · Keteng Plates",
};

export default async function KitchenPage({ searchParams }: PageProps<"/staff/kitchen">) {
  // Read the request first: that tells Next.js this page is built per request,
  // so it may read the clock afterwards ("today" must never be cached).
  const requested = (await searchParams).date;
  const now = new Date();
  const today = malaysiaDateOf(now);
  // The shop only takes same-day orders, so days after today are not shown.
  const date = isDateString(requested) && requested <= today ? requested : today;

  const totals = await getKitchenTotals(await createClient(), date);
  if (totals === null) redirect("/staff/login");

  return (
    <KitchenTotalsView key={date} date={date} today={today} initialTotals={totals} loadedAt={now.toISOString()} />
  );
}
