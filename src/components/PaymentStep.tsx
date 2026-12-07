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
import { saveOrder, type SavedOrder } from "@/lib/pending-order";
import { prepareReceipt } from "@/lib/receipt-image";
import { createClient } from "@/lib/supabase/client";
import { getCustomerPaymentStatus } from "@/lib/supabase/customer-payment-store";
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
  const [paymentReference, setPaymentReference] = useState(initialOrder.paymentReference ?? "");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [uploadError, setUploadError] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  // The file reached storage but was not attached yet; a retry reuses it.
  const [uploadedReceipt, setUploadedReceipt] = useState<{ path: string; uploadGrantId: string } | null>(null);
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null);
  const [paymentStatusError, setPaymentStatusError] = useState(
    initialOrder.customerAccessToken
      ? ""
      : "This order was placed before secure customer access was added. Contact the shop for help; the order reference alone cannot authorize receipt uploads.",
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasAuthorizedStatus, setHasAuthorizedStatus] = useState(false);
  const [receiptUploadAllowed, setReceiptUploadAllowed] = useState(false);

  const refreshPaymentStatus = useCallback(async () => {
    if (!order.customerAccessToken) return;

    setIsRefreshing(true);
    try {
      const latest = await getCustomerPaymentStatus(
        createClient(),
        order.reference,
        order.customerAccessToken,
      );
      if (!latest) {
        setPaymentStatusError(
          "We could not confirm access to this order on this phone. Please check the saved order or contact the shop.",
        );
        setHasAuthorizedStatus(false);
        setReceiptUploadAllowed(false);
        return;
      }

      setOrder((current) => {
        if (
          current.paymentStatus === latest.paymentStatus &&
          current.rejectionReason === latest.rejectionReason &&
          current.rejectionNote === latest.rejectionNote
        ) {
          return current;
        }
        return {
          ...current,
          paymentStatus: latest.paymentStatus,
          rejectionReason: latest.rejectionReason,
          rejectionNote: latest.rejectionNote,
        };
      });
      setHasAuthorizedStatus(true);
      setReceiptUploadAllowed(latest.canUploadReceipt);
      setPaymentStatusError("");
    } catch {
      setPaymentStatusError("Could not refresh payment status. Check your connection and try again.");
      setHasAuthorizedStatus(false);
      setReceiptUploadAllowed(false);
    } finally {
      setIsRefreshing(false);
    }
  }, [order.customerAccessToken, order.reference]);

  useEffect(() => {
    if (!order.customerAccessToken) return;
    const timeoutId = window.setTimeout(() => {
      void refreshPaymentStatus();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [order.customerAccessToken, refreshPaymentStatus]);

  useEffect(() => {
    if (hasAuthorizedStatus) saveOrder(getBrowserStorage(), order);
  }, [hasAuthorizedStatus, order]);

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
    if (!order.customerAccessToken || !hasAuthorizedStatus || !receiptUploadAllowed) {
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

      await uploadPaymentReceipt(createClient(), {
        orderReference: order.reference,
        paymentReference: referenceCheck.value,
        customerAccessToken: order.customerAccessToken,
        receipt,
      });

      const updated: SavedOrder = {
        ...order,
        paymentStatus: "pending_review",
        paymentReference: referenceCheck.value,
        rejectionReason: null,
        rejectionNote: null,
      };
      saveOrder(getBrowserStorage(), updated);
      setOrder(updated);
      setReceiptUploadAllowed(false);
      setUploadedReceipt(null);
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
    setSaveResult(await saveOrderSummaryImage(order));
  };

  const canShowUploadForm = hasAuthorizedStatus && receiptUploadAllowed;
  const payStepIsVisible = order.paymentStatus === "awaiting_receipt" || order.paymentStatus === "rejected";
  const titleByStatus = {
    awaiting_receipt: "Now pay for your order",
    pending_review: "Receipt received",
    verified: "Payment verified",
    rejected: "Receipt needs correction",
  } as const;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:py-10">
      <section
        role="status"
        className={`rounded-3xl border p-5 sm:p-6 ${
          order.paymentStatus === "rejected"
            ? "border-[#efc8b7] bg-[#fff0e5] text-[#8b3f22]"
            : order.paymentStatus === "verified"
              ? "border-[#b9d8c3] bg-[#edf5ef] text-[#143f31]"
              : order.paymentStatus === "pending_review"
                ? "border-[#f1d0a6] bg-[#fff8e9] text-[#875a16]"
                : "border-[#e6dfd3] bg-white text-[#143f31]"
        }`}
      >
        <p className="text-sm font-bold text-brand-orange">Order {order.reference}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{titleByStatus[order.paymentStatus]}</h1>
        {order.paymentStatus === "awaiting_receipt" ? (
          <p className="mt-2 text-sm">
            Your order is saved on this phone. Pay using your banking or e-wallet app, then upload the receipt below.
          </p>
        ) : null}
        {order.paymentStatus === "pending_review" ? (
          <p className="mt-2 text-sm">
            A staff member will check your payment. It has not been automatically verified.
          </p>
        ) : null}
        {order.paymentStatus === "verified" ? (
          <p className="mt-2 text-sm">A staff member has checked and verified your payment.</p>
        ) : null}
        {order.paymentStatus === "rejected" ? (
          <p className="mt-2 text-sm">
            {order.rejectionReason
              ? `Reason: ${describeRejection(order.rejectionReason, order.rejectionNote)}.`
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

        {order.paymentReference ? (
          <p className="text-sm text-[#627269]">
            Payment reference: <span className="font-semibold text-[#143f31]">{order.paymentReference}</span>
          </p>
        ) : null}

        <section className="rounded-2xl border border-[#d8d0c3] bg-white p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[#627269]">
              {isRefreshing ? "Checking the latest payment status…" : "Payment status is checked by the shop."}
            </p>
            <button
              type="button"
              onClick={() => void refreshPaymentStatus()}
              disabled={isRefreshing || !order.customerAccessToken}
              className="min-h-11 rounded-xl border border-[#1d5b45] px-4 font-semibold text-[#1d5b45] hover:bg-[#edf5ef] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRefreshing ? "Refreshing…" : "Refresh payment status"}
            </button>
          </div>
          {paymentStatusError ? (
            <p role="alert" className="mt-3 text-sm text-[#8b3f22]">
              {paymentStatusError}
            </p>
          ) : null}
        </section>

        {payStepIsVisible ? (
          <section className="rounded-3xl border border-[#e6dfd3] bg-white p-5 sm:p-6">
            <h2 className="text-xl font-bold text-[#143f31]">1. Pay</h2>
            <div className="mt-3 flex items-baseline justify-between gap-3">
              <span>Amount to pay</span>
              <span className="text-3xl font-bold tabular-nums text-[#1d5b45]">
                {formatRinggit(order.totalSen)}
              </span>
            </div>
            <p className="mt-1 text-sm text-[#627269]">Delivery batch: {order.batchLabel}</p>
            <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl bg-[#f3efe7] p-3 sm:p-4">
              <Image
                src="/duitnow-qr.jpeg"
                alt="Official DuitNow QR code for Bonda Keteng Enterprise"
                width={768}
                height={1206}
                sizes="(max-width: 640px) 100vw, 384px"
                unoptimized
                className="h-auto w-full max-w-96 rounded-lg"
              />
              <p className="text-center text-sm font-medium text-[#143f31]">
                Scan this QR using your banking or e-wallet app.
              </p>
            </div>
            <p className="mt-3 text-sm leading-6 text-[#627269]">
              Use your banking or e-wallet app to pay the exact amount. Return to this page and upload
              your receipt below. A staff member will check the payment manually; it is not automatically
              verified.
            </p>
          </section>
        ) : null}

        {canShowUploadForm ? (
          <form
            onSubmit={handleUpload}
            noValidate
            className="rounded-3xl border border-[#e6dfd3] bg-white p-5 sm:p-6"
          >
            <h2 className="text-xl font-bold text-[#143f31]">
              2. {order.paymentStatus === "rejected" ? "Upload a corrected receipt" : "Upload your receipt"}
            </h2>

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
                  setUploadedReceipt(null);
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
              {isUploading
                ? "Uploading receipt…"
                : uploadError
                  ? "Try again"
                  : order.paymentStatus === "rejected"
                    ? "Upload corrected receipt"
                    : "Upload receipt"}
            </button>
          </form>
        ) : null}

        {hasAuthorizedStatus &&
        order.paymentStatus === "rejected" &&
        !receiptUploadAllowed ? (
          <p role="status" className="rounded-xl border border-[#f1d0a6] bg-[#fff8e9] p-3 text-sm text-[#875a16]">
            This order cannot accept a replacement receipt. Please contact the shop with your order reference.
          </p>
        ) : null}

        {order.paymentStatus !== "awaiting_receipt" ? (
          <div className="flex flex-col gap-3">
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
                {saveResult === "cancelled" || saveResult === "failed"
                  ? ` Your reference is ${order.reference}.`
                  : ""}
              </p>
            ) : null}
          </div>
        ) : null}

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
        <Link href="/" className="font-semibold text-[#1d5b45] underline underline-offset-4">
          Back to menu
        </Link>
      </div>
    </main>
  );
}
