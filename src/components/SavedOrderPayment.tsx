"use client";

// The /payment page: reads the order saved on this phone and shows the payment
// step. This is what brings customers back after their bank app reloads the page.
import Link from "next/link";
import { useSavedOrder } from "@/lib/use-saved-order";
import { PaymentStep } from "./PaymentStep";

export function SavedOrderPayment() {
  const order = useSavedOrder();

  if (order === undefined) {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <p role="status" className="text-[#627269]">
          Loading your order…
        </p>
      </main>
    );
  }

  if (order === null) {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <div className="rounded-2xl border border-dashed border-[#d8d0c3] bg-white px-4 py-10 text-center">
          <h1 className="text-xl font-semibold text-[#143f31]">No recent order on this phone</h1>
          <p className="mt-2 text-[#627269]">Save the order on this phone to check its latest progress here.</p>
          <Link href="/" className="mt-4 inline-block font-semibold text-[#1d5b45] underline underline-offset-4">
            Back to menu
          </Link>
        </div>
      </main>
    );
  }

  return <PaymentStep key={order.reference} order={order} savedOnPhone />;
}
