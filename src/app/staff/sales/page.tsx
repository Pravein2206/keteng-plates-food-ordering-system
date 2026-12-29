import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SalesDashboard } from "@/components/SalesDashboard";
import { malaysiaDateOf } from "@/lib/malaysia-day";
import { resolveSalesPeriod } from "@/lib/sales-report";
import { getSalesReport } from "@/lib/supabase/sales-store";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Sales · Keteng Plates",
};

export default async function SalesPage({ searchParams }: PageProps<"/staff/sales">) {
  const { view, period: key } = await searchParams;
  // Wait for the real request before reading the clock, so "today" is never cached.
  await connection();
  const now = new Date();
  const today = malaysiaDateOf(now);
  const period = resolveSalesPeriod(view, key, today);

  const result = await getSalesReport(await createClient(), period);
  if (result === null) redirect("/staff/login");

  return <SalesDashboard period={period} {...result} today={today} loadedAt={now.toISOString()} />;
}
