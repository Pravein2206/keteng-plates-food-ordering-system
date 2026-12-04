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
  const now = new Date();
  const today = malaysiaDateOf(now);
  const requested = (await searchParams).date;
  // The shop only takes same-day orders, so days after today are not shown.
  const date = isDateString(requested) && requested <= today ? requested : today;

  const totals = await getKitchenTotals(await createClient(), date);
  if (totals === null) redirect("/staff/login");

  return (
    <KitchenTotalsView key={date} date={date} today={today} initialTotals={totals} loadedAt={now.toISOString()} />
  );
}
