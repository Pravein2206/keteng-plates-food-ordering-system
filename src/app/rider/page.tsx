import { redirect } from "next/navigation";
import { connection } from "next/server";
import { RiderDeliverySearch } from "@/components/RiderDeliverySearch";
import { getRider } from "@/lib/supabase/rider-access";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function RiderPage() {
  await connection();
  const rider = await getRider(await createClient());
  if (!rider) redirect("/rider/login");

  return <RiderDeliverySearch key={rider.id} />;
}
