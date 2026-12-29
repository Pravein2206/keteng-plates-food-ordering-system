import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { StaffMenuEditor } from "@/components/StaffMenuEditor";
import { getMenu } from "@/lib/menu";
import { isStaffUser } from "@/lib/staff-orders";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Edit menu · Keteng Plates",
};

export default async function StaffMenuPage() {
  await connection();
  const client = await createClient();
  const { data, error } = await client.auth.getUser();
  if (error || !isStaffUser(data.user)) redirect("/staff/login");

  return <StaffMenuEditor categories={await getMenu(client)} />;
}
