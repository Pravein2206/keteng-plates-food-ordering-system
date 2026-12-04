"use client";

// Shows the order reference large and easy to read, with a Copy button.
import { useState } from "react";

export function OrderReferenceCard({ reference }: { reference: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <div className="rounded-2xl border border-[#c5d5cb] bg-white p-4">
      <p className="text-sm font-semibold text-[#627269]">Your order reference</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <p className="break-all font-mono text-2xl font-bold tracking-wide text-[#143f31]">{reference}</p>
        <button
          type="button"
          onClick={copy}
          className="min-h-11 rounded-xl border border-[#1d5b45] px-4 font-semibold text-[#1d5b45] hover:bg-[#edf5ef]"
        >
          {copyState === "copied" ? "Copied" : "Copy"}
        </button>
      </div>
      <p role="status" className="mt-2 text-sm text-[#627269]">
        {copyState === "copied"
          ? "Reference copied."
          : copyState === "failed"
            ? "Could not copy. Please write the reference down or take a screenshot."
            : "Keep this reference to check your order later."}
      </p>
    </div>
  );
}
