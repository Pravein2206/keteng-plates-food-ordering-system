"use client";

// After ordering: pay, then upload the receipt and payment reference ID (US05).
// Once the receipt is received, offer "Save order details".
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getBrowserStorage } from "@/lib/cart-storage";
import { formatRinggit } from "@/lib/money";
import { saveOrderSummaryImage, type SaveResult } from "@/lib/order-summary-image";
import { checkPaymentReference, describeRejection } from "@/lib/payment-receipt";
import { getPaymentTrackingLabel } from "@/lib/order-tracking";
import { loadSavedOrder, saveOrder, type SavedOrder } from "@/lib/pending-order";
import { prepareReceipt } from "@/lib/receipt-image";
import { createClient } from "@/lib/supabase/client";
import { getCustomerOrderTracking, type CustomerOrderTracking } from "@/lib/supabase/customer-order-tracking-store";
import { ReceiptUploadError, uploadPaymentReceipt } from "@/lib/supabase/receipt-store";
import { OrderReferenceCard } from "./OrderReferenceCard";
import { OrderTrackingTimeline } from "./OrderTrackingTimeline";

const inputClass =
  "mt-2 min-h-12 w-full rounded-xl border border-border bg-[#fffdf9] px-4 text-base text-foreground outline-none placeholder:text-[#68786e] focus:border-brand-green focus:ring-4 focus:ring-brand-green/15 aria-invalid:border-brand-rust aria-invalid:focus:ring-brand-rust/15";

const saveMessages: Record<SaveResult, string> = {
  shared: "Order details ready. Choose “Save Image” to keep them in your photos.",
  downloaded: "Order details saved to your downloads.",
  cancelled: "Not saved. Please copy your reference or take a screenshot of this page.",
  failed: "Could not save the picture. Please copy your reference or take a screenshot of this page.",
};

type FieldErrors = { file?: string; paymentReference?: string };

type TrackingState =
  | { kind: "loading" }
  | { kind: "confirmed"; status: CustomerOrderTracking }
  | { kind: "unavailable"; message: string };

export function PaymentStep({
  order,
  savedOnPhone,
}: {
  order: SavedOrder;
  savedOnPhone: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [paymentReference, setPaymentReference] = useState(order.paymentReference ?? "");
  const [attachedPaymentReference, setAttachedPaymentReference] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [uploadError, setUploadError] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  // The file reached storage but was not attached yet; a retry reuses it.
  const [uploadedReceipt, setUploadedReceipt] = useState<{ path: string; uploadGrantId: string } | null>(null);
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null);
  const [tracking, setTracking] = useState<TrackingState>(
    order.customerAccessToken
      ? { kind: "loading" }
      : {
          kind: "unavailable",
          message: "This order predates secure customer access. Contact the shop for help with tracking or receipt uploads.",
        },
  );
  const confirmed = tracking.kind === "confirmed" ? tracking.status : null;
  const isRefreshing = tracking.kind === "loading";
  const savedPaymentReference = attachedPaymentReference ?? order.paymentReference;

  const refreshOrderStatus = useCallback(async () => {
    if (!order.customerAccessToken) return;

    setTracking({ kind: "loading" });
    try {
      const latest = await getCustomerOrderTracking(
        createClient(),
        order.reference,
        order.customerAccessToken,
      );
      if (!latest) {
        setTracking({
          kind: "unavailable",
          message: "We could not confirm access to this order on this phone. Contact the shop for help.",
        });
        return;
      }
      setTracking({ kind: "confirmed", status: latest });
    } catch {
      setTracking({
        kind: "unavailable",
        message: "Could not refresh order progress. Check your connection and try again.",
      });
    }
  }, [order.customerAccessToken, order.reference]);

  useEffect(() => {
    if (!order.customerAccessToken) return;
    const timeoutId = window.setTimeout(() => {
      void refreshOrderStatus();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [order.customerAccessToken, refreshOrderStatus]);

  useEffect(() => {
    if (!confirmed) return;
    const storage = getBrowserStorage();
    const saved = loadSavedOrder(storage);
    if (saved && (saved.reference !== order.reference || saved.customerAccessToken !== order.customerAccessToken)) return;
    if (savedOnPhone && !saved) return;
    saveOrder(storage, {
      ...(saved ?? order),
      paymentReference: attachedPaymentReference ?? saved?.paymentReference ?? order.paymentReference,
      paymentStatus: confirmed.paymentStatus,
      rejectionReason: confirmed.rejectionReason,
      rejectionNote: confirmed.rejectionNote,
    });
  }, [attachedPaymentReference, confirmed, order, savedOnPhone]);

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isUploading) return;
    setUploadError("");

    const referenceCheck = checkPaymentReference(paymentReference);
    const errors: FieldErrors = {};
    if (!file && !uploadedReceipt) errors.file = "Choose a photo, screenshot or PDF of your receipt.";
    if (!referenceCheck.ok) errors.paymentReference = referenceCheck.error;
    setFieldErrors(errors);
    if (errors.file || !referenceCheck.ok) return;
    if (!order.customerAccessToken || !confirmed?.canUploadReceipt) {
      setUploadError("Refresh payment status before uploading a receipt.");
      return;
    }

    setIsUploading(true);
    try {
      let receipt: Parameters<typeof uploadPaymentReceipt>[1]["receipt"];
      if (uploadedReceipt) {
        receipt = {
          existingPath: uploadedReceipt.path,
          uploadGrantId: uploadedReceipt.uploadGrantId,
        };
      } else {
        if (!file) return;
        const prepared = await prepareReceipt(file);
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

      const result = await uploadPaymentReceipt(createClient(), {
        orderReference: order.reference,
        paymentReference: referenceCheck.value,
        customerAccessToken: order.customerAccessToken,
        receipt,
      });

      setFile(null);
      setUploadedReceipt(null);
      if (result === "status_changed") {
        await refreshOrderStatus();
      } else {
        setAttachedPaymentReference(referenceCheck.value);
        setTracking({
          kind: "confirmed",
          status: {
            paymentStatus: "pending_review",
            fulfillmentStatus: confirmed.fulfillmentStatus,
            rejectionReason: null,
            rejectionNote: null,
            canUploadReceipt: false,
          },
        });
      }
    } catch (error) {
      if (error instanceof ReceiptUploadError) {
        setUploadedReceipt(
          error.uploadedPath && error.uploadGrantId
            ? { path: error.uploadedPath, uploadGrantId: error.uploadGrantId }
            : null,
        );
        setUploadError(error.message);
      } else {
        setUploadError("We could not upload your receipt. Check your connection and try again.");
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleSave = async () => {
    if (!confirmed) return;
    setSaveResult(await saveOrderSummaryImage({
      ...order,
      paymentReference: savedPaymentReference,
      paymentStatus: confirmed.paymentStatus,
    }));
  };

  const paymentStatus = confirmed?.paymentStatus;
  const canShowUploadForm = confirmed?.canUploadReceipt === true;

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <section
        role="status"
        className={`rounded-3xl border p-4 shadow-card transition-colors duration-200 sm:p-6 ${
          paymentStatus === "rejected"
            ? "border-[#efc8b7] bg-[#fff0e5] text-[#8b3f22]"
            : paymentStatus === "verified"
              ? "border-[#b9d8c3] bg-[#edf5ef] text-[#143f31]"
              : paymentStatus === "pending_review"
                ? "border-[#f1d0a6] bg-[#fff8e9] text-[#875a16]"
                : "border-[#e6dfd3] bg-white text-[#143f31]"
        }`}
      >
        <p className="wrap-anywhere text-sm font-semibold text-current">Order {order.reference}</p>
        <h1 key={paymentStatus} className="state-enter mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          {paymentStatus ? getPaymentTrackingLabel(paymentStatus) : "Order status"}
        </h1>
        {paymentStatus === "pending_review" ? (
          <p className="mt-2 text-sm">
            A staff member will check your payment. It has not been automatically verified.
          </p>
        ) : null}
        {paymentStatus === "verified" ? (
          <p className="mt-2 text-sm">A staff member has checked and verified your payment.</p>
        ) : null}
        {confirmed?.paymentStatus === "rejected" ? (
          <p className="mt-2 text-sm">
            {confirmed.rejectionReason
              ? `Reason: ${describeRejection(confirmed.rejectionReason, confirmed.rejectionNote)}.`
              : "Please check the rejection details with the shop."}{" "}
            {canShowUploadForm ? "Upload a corrected receipt for staff to review again." : ""}
          </p>
        ) : null}
      </section>

      <div className="mt-5 flex flex-col gap-5">
        <OrderReferenceCard reference={order.reference} />
        {!savedOnPhone ? (
          <p role="alert" className="rounded-xl border border-[#efc8b7] bg-[#fff0e5] p-3 text-sm text-[#8b3f22]">
            We could not save this order on your phone. Please copy your reference before leaving this page.
          </p>
        ) : null}

        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p role="status" className="text-sm text-[#627269]">
              {isRefreshing && "Checking the latest order status…"}
              {confirmed && (confirmed.fulfillmentStatus === null
                ? "Payment status confirmed. Delivery tracking is unavailable."
                : "Order progress confirmed by the shop.")}
              {tracking.kind === "unavailable" && "Current status is unavailable."}
            </p>
            {order.customerAccessToken ? (
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  void refreshOrderStatus();
                }}
                disabled={isRefreshing || isUploading}
                className="touch-feedback min-h-11 shrink-0 rounded-xl border border-brand-green px-4 text-sm font-semibold text-brand-green hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isRefreshing ? "Refreshing…" : "Refresh order status"}
              </button>
            ) : null}
          </div>
          {tracking.kind === "unavailable" ? (
            <p role="alert" className="state-enter mt-3 text-sm text-[#8b3f22]">
              {tracking.message}
            </p>
          ) : null}
        </section>

        {canShowUploadForm ? (
          <div className="state-enter grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <section aria-labelledby="pay-heading" className="rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-6">
              <h2 id="pay-heading" className="text-xl font-bold text-brand-green-dark">1. Pay</h2>
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <span>Amount to pay</span>
                <span className="text-3xl font-bold tabular-nums text-[#1d5b45]">
                  {formatRinggit(order.totalSen)}
                </span>
              </div>
              <p className="mt-1 text-sm text-[#627269]">Delivery batch: {order.batchLabel}</p>
              <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl bg-surface-muted p-3 sm:p-4">
                <Image
                  src="/duitnow-qr.jpeg"
                  alt="Official DuitNow QR code for Bonda Keteng Enterprise"
                  width={768}
                  height={1206}
                  unoptimized
                  className="h-auto w-full max-w-64 rounded-lg"
                />
                <p className="text-center text-sm font-medium text-[#143f31]">
                  Scan this QR using your banking or e-wallet app.
                </p>
                <a href="/duitnow-qr.jpeg" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand-green underline underline-offset-4">
                  Open full-size QR
                </a>
              </div>
              <p className="mt-3 text-sm leading-6 text-[#627269]">
                Pay the exact amount and upload your receipt below. A staff member will check your payment.
              </p>
            </section>

            <form
              aria-labelledby="receipt-heading"
              onSubmit={handleUpload}
              noValidate
              className="min-w-0 rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-6"
            >
              <h2 id="receipt-heading" className="text-xl font-bold text-brand-green-dark">
                2. {paymentStatus === "rejected" ? "Upload a corrected receipt" : "Upload your receipt"}
              </h2>

              <div className="mt-4 rounded-xl border border-dashed border-border bg-surface-muted/50 p-3 transition-colors focus-within:border-brand-green has-[input[aria-invalid=true]]:border-brand-rust">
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
                    setUploadedReceipt(null);
                    setFieldErrors((current) => ({ ...current, file: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.file)}
                  aria-describedby={fieldErrors.file ? "receipt-file-hint receipt-file-error" : "receipt-file-hint"}
                  className="mt-2 block w-full min-w-0 overflow-hidden text-sm whitespace-nowrap file:mr-2 file:min-h-11 file:cursor-pointer file:rounded-lg file:border-0 file:bg-brand-green file:px-3 file:font-semibold file:text-white"
                />
                <p id="receipt-file-hint" className="mt-1 text-sm text-[#627269]">
                  JPG, PNG or PDF, up to 5 MB. Big photos are made smaller automatically.
                </p>
                {fieldErrors.file ? (
                  <p id="receipt-file-error" className="state-enter mt-1 text-sm text-brand-rust">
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
                    fieldErrors.paymentReference
                      ? "payment-reference-hint payment-reference-error"
                      : "payment-reference-hint"
                  }
                  className={inputClass}
                />
                <p id="payment-reference-hint" className="mt-1 text-sm text-[#627269]">
                  Find it on your bank or e-wallet receipt (Reference ID or Transaction ID).
                </p>
                {fieldErrors.paymentReference ? (
                  <p id="payment-reference-error" className="state-enter mt-1 text-sm text-brand-rust">
                    {fieldErrors.paymentReference}
                  </p>
                ) : null}
              </div>

              {uploadError ? (
                <p role="alert" className="state-enter mt-4 rounded-xl border border-[#efc8b7] bg-brand-orange-soft p-3 text-sm text-[#8b3f22]">
                  {uploadError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={isUploading}
                className="touch-feedback mt-5 flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-green px-5 font-bold text-white hover:bg-brand-green-dark disabled:cursor-wait disabled:opacity-60"
              >
                {isUploading
                  ? "Uploading receipt…"
                  : uploadError
                    ? "Try again"
                     : paymentStatus === "rejected"
                      ? "Upload corrected receipt"
                      : "Upload receipt"}
              </button>
            </form>
          </div>
        ) : null}

        {confirmed?.fulfillmentStatus ? (
          <OrderTrackingTimeline paymentStatus={confirmed.paymentStatus} fulfillmentStatus={confirmed.fulfillmentStatus} />
        ) : null}

        {paymentStatus === "rejected" && !canShowUploadForm ? (
          <p role="status" className="rounded-xl border border-[#f1d0a6] bg-[#fff8e9] p-3 text-sm text-[#875a16]">
            This order cannot accept a replacement receipt. Please contact the shop with your order reference.
          </p>
        ) : null}

        {paymentStatus && paymentStatus !== "awaiting_receipt" ? (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={handleSave}
              className="touch-feedback min-h-12 rounded-xl bg-brand-green px-5 font-bold text-white hover:bg-brand-green-dark"
            >
              Save order details
            </button>
            {saveResult ? (
              <p
                role={saveResult === "cancelled" || saveResult === "failed" ? "alert" : "status"}
                className="state-enter rounded-xl border border-[#f1d0a6] bg-[#fff8e9] p-3 text-sm text-[#875a16]"
              >
                {saveMessages[saveResult]}
                {saveResult === "cancelled" || saveResult === "failed"
                  ? ` Your reference is ${order.reference}.`
                  : ""}
              </p>
            ) : null}
          </div>
        ) : null}

        <section className="rounded-3xl border border-[#e6dfd3] bg-white p-5 text-sm sm:p-6">
          <h2 className="font-semibold text-[#143f31]">
            {savedOnPhone ? "Order details saved on this phone" : "Your order details"}
          </h2>
          {savedPaymentReference ? (
            <p className="mt-2 text-[#627269]">
              Payment reference: <span className="font-semibold text-[#143f31]">{savedPaymentReference}</span>
            </p>
          ) : null}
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
        <Link href="/" className="font-semibold text-[#1d5b45] underline underline-offset-4">
          Back to menu
        </Link>
      </div>
    </main>
  );
}
