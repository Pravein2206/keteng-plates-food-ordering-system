"use client";

// "Download PDF" for one order. Customers prove access with the token saved on
// their phone; staff with their sign-in. It only reads the order, so pressing it
// again after an error is always safe.
import Link from "next/link";
import { useState } from "react";
import { orderSummaryFileName } from "@/lib/order-summary";
import { saveFile } from "@/lib/save-file";

type Props = { reference: string; className: string } & (
  | { orderId: number; customerAccessToken?: undefined }
  | { customerAccessToken: string; orderId?: undefined }
);

export function OrderPdfButton({ reference, className, orderId, customerAccessToken }: Props) {
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const download = async () => {
    setIsPreparing(true);
    setError("");
    setNeedsSignIn(false);
    try {
      const response = customerAccessToken
        ? await fetch("/api/orders/summary", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ reference, customerAccessToken }),
          })
        : await fetch(`/api/staff/orders/${orderId}/summary`, { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Could not prepare the order PDF. Please try again.");
        setNeedsSignIn(response.status === 401);
        return;
      }
      await saveFile(await response.blob(), orderSummaryFileName(reference));
    } catch {
      setError("Could not download the PDF. Check your connection and try again.");
    } finally {
      setIsPreparing(false);
    }
  };

  return (
    <div>
      <button type="button" onClick={() => void download()} disabled={isPreparing} className={className}>
        {isPreparing ? "Preparing PDF…" : error ? "Try PDF again" : "Download PDF"}
      </button>
      {error ? (
        <p role="alert" className="state-enter mt-2 text-sm text-brand-rust">
          {error}{" "}
          {needsSignIn ? (
            <Link href="/staff/login" className="font-bold underline underline-offset-4">
              Sign in
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
