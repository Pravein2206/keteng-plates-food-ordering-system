import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DispatchDashboard } from "@/components/DispatchDashboard";
import { isDateString, malaysiaDateOf } from "@/lib/malaysia-day";
import { createClient } from "@/lib/supabase/server";
import { getStaffDispatch } from "@/lib/supabase/dispatch-store";

export const instant = false;
export const metadata = { title: "Dispatch · Keteng Plates" };

export default async function DispatchPage({ searchParams }: PageProps<"/staff/dispatch">) {
  await connection();
  const requested = (await searchParams).date;
  const now = new Date();
  const today = malaysiaDateOf(now);
  const date = isDateString(requested) && requested <= today ? requested : today;
  const dispatch = await getStaffDispatch(await createClient(), date);
  if (!dispatch) redirect("/staff/login");

  return <DispatchDashboard key={date} date={date} today={today} {...dispatch} />;
}
