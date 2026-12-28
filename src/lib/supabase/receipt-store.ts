// Uploads a payment receipt to the private bucket using a short-lived database
// grant. The customer access token is never included in the object path.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isCustomerAccessToken } from "@/lib/customer-access";
import { isOrderReference } from "@/lib/order-reference";

export const RECEIPT_BUCKET = "payment-receipts";

export class ReceiptUploadError extends Error {
  constructor(
    message: string,
    // The file was stored but not attached yet: retry should reuse this path.
    readonly uploadedPath: string | null = null,
    readonly uploadGrantId: string | null = null,
  ) {
    super(message);
    this.name = "ReceiptUploadError";
  }
}

const GENERIC_ERROR = "We could not upload your receipt. Check your connection and try again.";
const UPLOAD_UNAVAILABLE = "Receipt upload is not available";
const UPLOAD_LIMIT_ERROR =
  "For security, up to 5 receipt upload attempts are allowed per order every 24 hours. Please contact the shop if you need help.";

export async function uploadPaymentReceipt(
  client: SupabaseClient,
  input: {
    orderReference: string;
    paymentReference: string;
    customerAccessToken: string;
    // A new file to upload, or the path of a file a previous try already uploaded.
    receipt:
      | { file: Blob; contentType: string; extension: string }
      | { existingPath: string; uploadGrantId: string };
  },
): Promise<"attached" | "status_changed"> {
  if (!isOrderReference(input.orderReference) || !isCustomerAccessToken(input.customerAccessToken)) {
    throw new ReceiptUploadError(GENERIC_ERROR);
  }

  let path: string;
  let uploadGrantId: string;

  if ("existingPath" in input.receipt) {
    path = input.receipt.existingPath;
    uploadGrantId = input.receipt.uploadGrantId;
  } else {
    const { file, contentType, extension } = input.receipt;
    const { data: grantData, error: grantError } = await client.rpc("create_customer_receipt_upload_grant", {
      p_order_reference: input.orderReference,
      p_customer_access_token: input.customerAccessToken,
      p_file_extension: extension,
    });
    if (grantError?.message === "Receipt upload limit reached") {
      throw new ReceiptUploadError(UPLOAD_LIMIT_ERROR);
    }
    if (grantError?.message === UPLOAD_UNAVAILABLE) return "status_changed";
    if (grantError || typeof grantData !== "string" || !/^[0-9a-f-]{36}$/i.test(grantData)) {
      throw new ReceiptUploadError(GENERIC_ERROR);
    }

    uploadGrantId = grantData;
    const newPath = `${input.orderReference}/${uploadGrantId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await client.storage.from(RECEIPT_BUCKET).upload(newPath, file, {
      contentType,
      upsert: false,
    });
    if (error) throw new ReceiptUploadError(GENERIC_ERROR);
    path = newPath;
  }

  const { error } = await client.rpc("attach_customer_payment_receipt", {
    p_order_reference: input.orderReference,
    p_customer_access_token: input.customerAccessToken,
    p_upload_grant_id: uploadGrantId,
    p_receipt_path: path,
    p_payment_reference: input.paymentReference,
  });
  if (error) {
    // Another tab or staff action may have changed whether the order accepts a receipt.
    if (error.message === UPLOAD_UNAVAILABLE || error.message === "Receipt already received") {
      return "status_changed";
    }
    throw new ReceiptUploadError(GENERIC_ERROR, path, uploadGrantId);
  }
  return "attached";
}
