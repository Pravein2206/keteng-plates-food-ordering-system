// Uploads a payment receipt straight from the customer's phone to the private
// "payment-receipts" bucket, then attaches it to the order.
// Storage rules (0005_payment_review.sql) only allow uploads into the folder of an
// order that is still waiting for its receipt, so the publishable key is enough.
import type { SupabaseClient } from "@supabase/supabase-js";

export const RECEIPT_BUCKET = "payment-receipts";

export class ReceiptUploadError extends Error {
  constructor(
    message: string,
    // The file was stored but not attached yet: retry should reuse this path.
    readonly uploadedPath: string | null = null,
  ) {
    super(message);
    this.name = "ReceiptUploadError";
  }
}

const GENERIC_ERROR = "We could not upload your receipt. Check your connection and try again.";

export async function uploadPaymentReceipt(
  client: SupabaseClient,
  input: {
    orderReference: string;
    paymentReference: string;
    // A new file to upload, or the path of a file a previous try already uploaded.
    receipt: { file: Blob; contentType: string; extension: string } | { existingPath: string };
  },
): Promise<"attached" | "already_received"> {
  let path: string;

  if ("existingPath" in input.receipt) {
    path = input.receipt.existingPath;
  } else {
    const { file, contentType, extension } = input.receipt;
    const newPath = `${input.orderReference}/${crypto.randomUUID()}.${extension}`;
    const { error } = await client.storage.from(RECEIPT_BUCKET).upload(newPath, file, {
      contentType,
      upsert: false,
    });
    if (error) throw new ReceiptUploadError(GENERIC_ERROR);
    path = newPath;
  }

  const { error } = await client.rpc("attach_payment_receipt", {
    p_order_reference: input.orderReference,
    p_receipt_path: path,
    p_payment_reference: input.paymentReference,
  });
  if (error) {
    // E.g. sent from another tab already. The order has its receipt, so we are done.
    if (error.message === "Receipt already received") return "already_received";
    throw new ReceiptUploadError(GENERIC_ERROR, path);
  }
  return "attached";
}
