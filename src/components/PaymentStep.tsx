"use client";

// After ordering: pay, then upload the receipt and payment reference ID (US05).
// Once the receipt is received, offer "Save order details".
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { getBrowserStorage } from "@/lib/cart-storage";
import { formatRinggit } from "@/lib/money";
import { saveOrderSummaryImage, type SaveResult } from "@/lib/order-summary-image";
import { checkPaymentReference } from "@/lib/payment-receipt";
import { saveOrder, type SavedOrder } from "@/lib/pending-order";
import { prepareReceipt } from "@/lib/receipt-image";
import { createClient } from "@/lib/supabase/client";
import { ReceiptUploadError, uploadPaymentReceipt } from "@/lib/supabase/receipt-store";
import { OrderReferenceCard } from "./OrderReferenceCard";

const inputClass =
  "mt-2 min-h-12 w-full rounded-xl border border-[#d8d0c3] bg-[#fffdf9] px-4 text-base text-[#18352b] outline-none placeholder:text-[#9a9f99] focus:border-[#1d5b45] focus:ring-4 focus:ring-[#1d5b45]/10";

const saveMessages: Record<SaveResult, string> = {
  shared: "Order details ready. Choose “Save Image” to keep them in your photos.",
  downloaded: "Order details saved to your downloads.",
  cancelled: "Not saved. Please copy your reference or take a screenshot of this page.",
  failed: "Could not save the picture. Please copy your reference or take a screenshot of this page.",
};

type FieldErrors = { file?: string; paymentReference?: string };

export function PaymentStep({
  order: initialOrder,
  savedOnPhone,
}: {
  order: SavedOrder;
  savedOnPhone: boolean;
}) {
  const [order, setOrder] = useState(initialOrder);
  const [file, setFile] = useState<File | null>(null);
  const [paymentReference, setPaymentReference] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [uploadError, setUploadError] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  // The file reached storage but was not attached yet; a retry reuses it.
  const [uploadedPath, setUploadedPath] = useState<string | null>(null);
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null);

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isUploading) return;
    setUploadError("");

    const referenceCheck = checkPaymentReference(paymentReference);
    const errors: FieldErrors = {};
    if (!file && !uploadedPath) errors.file = "Choose a photo, screenshot or PDF of your receipt.";
    if (!referenceCheck.ok) errors.paymentReference = referenceCheck.error;
    setFieldErrors(errors);
    if (errors.file || !referenceCheck.ok) return;

    setIsUploading(true);
    try {
      let receipt: Parameters<typeof uploadPaymentReceipt>[1]["receipt"];
      if (uploadedPath) {
        receipt = { existingPath: uploadedPath };
      } else {
        const prepared = await prepareReceipt(file!);
        if (!prepared.ok) {
          setFieldErrors({ file: prepared.error });
          return;
        }
        receipt = {
          file: prepared.file,
          contentType: prepared.check.contentType,
          extension: prepared.check.extension,
        };
      }

      await uploadPaymentReceipt(createClient(), {
        orderReference: order.reference,
        paymentReference: referenceCheck.value,
        receipt,
      });

      const updated: SavedOrder = {
        ...order,
        paymentStatus: "pending_review",
        paymentReference: referenceCheck.value,
      };
      saveOrder(getBrowserStorage(), updated);
      setOrder(updated);
    } catch (error) {
      if (error instanceof ReceiptUploadError) {
        setUploadedPath(error.uploadedPath);
        setUploadError(error.message);
      } else {
        setUploadError("We could not upload your receipt. Check your connection and try again.");
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleSave = async () => {
    setSaveResult(await saveOrderSummaryImage(order));
  };

  if (order.paymentStatus === "pending_review") {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:py-10">
        <section
          role="status"
          className="rounded-3xl border border-[#b9d8c3] bg-[#edf5ef] p-5 text-[#143f31] sm:p-6"
        >
          <h1 className="text-2xl font-bold">Receipt received</h1>
          <p className="mt-2">
            Thank you. The shop will check your payment. If there is a problem, they will contact you on
            WhatsApp.
          </p>
        </section>

        <div className="mt-5 flex flex-col gap-4">
          <OrderReferenceCard reference={order.reference} />
          {order.paymentReference ? (
            <p className="text-sm text-[#627269]">
              Payment reference: <span className="font-semibold text-[#143f31]">{order.paymentReference}</span>
            </p>
          ) : null}
          <button
            type="button"
            onClick={handleSave}
            className="min-h-12 rounded-xl bg-[#1d5b45] px-5 font-bold text-white hover:bg-[#143f31]"
          >
            Save order details
          </button>
          {saveResult ? (
            <p
              role={saveResult === "cancelled" || saveResult === "failed" ? "alert" : "status"}
              className="rounded-xl border border-[#f1d0a6] bg-[#fff8e9] p-3 text-sm text-[#875a16]"
            >
              {saveMessages[saveResult]}
              {saveResult === "cancelled" || saveResult === "failed" ? ` Your reference is ${order.reference}.` : ""}
            </p>
          ) : null}
          <Link href="/" className="font-semibold text-[#1d5b45] underline underline-offset-4">
            Back to menu
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:py-10">
      <section role="status" className="text-[#143f31]">
        <p className="text-sm font-bold text-brand-orange">Order placed</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">Now pay for your order</h1>
        <p className="mt-2 text-sm text-[#627269]">
          Your order is saved. It will be prepared once the shop has checked your payment.
        </p>
      </section>

      <div className="mt-5 flex flex-col gap-5">
        <OrderReferenceCard reference={order.reference} />
        {!savedOnPhone ? (
          <p role="alert" className="rounded-xl border border-[#efc8b7] bg-[#fff0e5] p-3 text-sm text-[#8b3f22]">
            We could not save this order on your phone. Please copy your reference before leaving this page.
          </p>
        ) : null}

        <section className="rounded-3xl border border-[#e6dfd3] bg-white p-5 sm:p-6">
          <h2 className="text-xl font-bold text-[#143f31]">1. Pay</h2>
          <div className="mt-3 flex items-baseline justify-between gap-3">
            <span>Amount to pay</span>
            <span className="text-2xl font-bold tabular-nums text-[#1d5b45]">{formatRinggit(order.totalSen)}</span>
          </div>
          <p className="mt-1 text-sm text-[#627269]">Delivery batch: {order.batchLabel}</p>
          <div className="mt-4 rounded-2xl border border-dashed border-[#d8d0c3] bg-[#f3efe7] p-4 text-center text-sm text-[#627269]">
            The shop&apos;s DuitNow QR and bank details will appear here.
          </div>
          <p className="mt-3 text-sm text-[#627269]">
            Pay the exact amount in your bank or e-wallet app, then come back to this page. If the page
            reloads, this phone will bring you back here.
          </p>
        </section>

        <form onSubmit={handleUpload} noValidate className="rounded-3xl border border-[#e6dfd3] bg-white p-5 sm:p-6">
          <h2 className="text-xl font-bold text-[#143f31]">2. Upload your receipt</h2>

          <div className="mt-4">
            <label htmlFor="receipt-file" className="font-medium">
              Receipt (photo, screenshot or PDF)
            </label>
            <input
              id="receipt-file"
              name="receipt"
              type="file"
              accept="image/jpeg,image/png,image/heic,image/heif,application/pdf"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setUploadedPath(null);
                setFieldErrors((current) => ({ ...current, file: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.file)}
              aria-describedby={fieldErrors.file ? "receipt-file-hint receipt-file-error" : "receipt-file-hint"}
              className="mt-2 block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-[#edf5ef] file:px-4 file:font-semibold file:text-[#1d5b45]"
            />
            <p id="receipt-file-hint" className="mt-1 text-sm text-[#627269]">
              JPG, PNG or PDF, up to 5 MB. Big photos are made smaller automatically.
            </p>
            {fieldErrors.file ? (
              <p id="receipt-file-error" className="mt-1 text-sm text-[#a94816]">
                {fieldErrors.file}
              </p>
            ) : null}
          </div>

          <div className="mt-4">
            <label htmlFor="payment-reference" className="font-medium">
              Payment reference ID
            </label>
            <input
              id="payment-reference"
              name="paymentReference"
              autoComplete="off"
              maxLength={40}
              value={paymentReference}
              onChange={(event) => {
                setPaymentReference(event.target.value);
                setFieldErrors((current) => ({ ...current, paymentReference: undefined }));
              }}
              placeholder="e.g. 20261205M12345678"
              aria-invalid={Boolean(fieldErrors.paymentReference)}
              aria-describedby={
                fieldErrors.paymentReference ? "payment-reference-hint payment-reference-error" : "payment-reference-hint"
              }
              className={inputClass}
            />
            <p id="payment-reference-hint" className="mt-1 text-sm text-[#627269]">
              Find it on your bank or e-wallet receipt (Reference ID or Transaction ID).
            </p>
            {fieldErrors.paymentReference ? (
              <p id="payment-reference-error" className="mt-1 text-sm text-[#a94816]">
                {fieldErrors.paymentReference}
              </p>
            ) : null}
          </div>

          {uploadError ? (
            <p role="alert" className="mt-4 rounded-xl border border-[#efc8b7] bg-[#fff0e5] p-3 text-sm text-[#8b3f22]">
              {uploadError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={isUploading}
            className="mt-5 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#e87932] px-5 font-bold text-white hover:bg-[#c85e1e] disabled:cursor-wait disabled:opacity-60"
          >
            {isUploading ? "Uploading receipt…" : uploadError ? "Try again" : "Upload receipt"}
          </button>
        </form>

        <section className="rounded-3xl border border-[#e6dfd3] bg-white p-5 text-sm sm:p-6">
          <h2 className="font-semibold text-[#143f31]">Your order</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {order.items.map((item) => (
              <li key={item.name} className="flex justify-between gap-3">
                <span>
                  {item.name} × {item.quantity}
                </span>
                <span className="tabular-nums">{formatRinggit(item.lineTotalSen)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t border-[#e6dfd3] pt-2 font-semibold">
            <span>Total (incl. delivery)</span>
            <span className="tabular-nums">{formatRinggit(order.totalSen)}</span>
          </p>
        </section>
      </div>
    </main>
  );
}
