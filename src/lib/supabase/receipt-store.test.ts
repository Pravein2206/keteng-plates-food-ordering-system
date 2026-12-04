import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RECEIPT_BUCKET, ReceiptUploadError, uploadPaymentReceipt } from "@/lib/supabase/receipt-store";

function fakeClient(options: { uploadError?: boolean; rpcError?: string } = {}) {
  const upload = vi.fn().mockResolvedValue({ error: options.uploadError ? { message: "denied" } : null });
  const from = vi.fn().mockReturnValue({ upload });
  const rpc = vi.fn().mockResolvedValue({ error: options.rpcError ? { message: options.rpcError } : null });
  return { client: { storage: { from }, rpc } as unknown as SupabaseClient, upload, from, rpc };
}

const input = {
  orderReference: "KP-TEST-2345-ABCD",
  paymentReference: "BANK1234",
  receipt: { file: new Blob(["x"], { type: "image/png" }), contentType: "image/png", extension: "png" },
};

describe("uploadPaymentReceipt", () => {
  test("uploads into the order's folder and then attaches the file", async () => {
    const { client, from, upload, rpc } = fakeClient();
    await expect(uploadPaymentReceipt(client, input)).resolves.toBe("attached");

    expect(from).toHaveBeenCalledWith(RECEIPT_BUCKET);
    const [path, , options] = upload.mock.calls[0];
    expect(path).toMatch(/^KP-TEST-2345-ABCD\/[0-9a-f-]{36}\.png$/);
    expect(options).toEqual({ contentType: "image/png", upsert: false });
    expect(rpc).toHaveBeenCalledWith("attach_payment_receipt", {
      p_order_reference: "KP-TEST-2345-ABCD",
      p_receipt_path: path,
      p_payment_reference: "BANK1234",
    });
  });

  test("does not attach anything when the upload fails", async () => {
    const { client, rpc } = fakeClient({ uploadError: true });
    await expect(uploadPaymentReceipt(client, input)).rejects.toBeInstanceOf(ReceiptUploadError);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("remembers the uploaded file when attaching fails, so a retry skips the upload", async () => {
    const first = fakeClient({ rpcError: "network" });
    const error = await uploadPaymentReceipt(first.client, input).catch((caught) => caught);
    expect(error).toBeInstanceOf(ReceiptUploadError);
    const savedPath = (error as ReceiptUploadError).uploadedPath!;
    expect(savedPath).toMatch(/^KP-TEST-2345-ABCD\//);

    const retry = fakeClient();
    await uploadPaymentReceipt(retry.client, { ...input, receipt: { existingPath: savedPath } });
    expect(retry.upload).not.toHaveBeenCalled();
    expect(retry.rpc.mock.calls[0][1].p_receipt_path).toBe(savedPath);
  });

  test("treats an order that already has a receipt as done", async () => {
    const { client } = fakeClient({ rpcError: "Receipt already received" });
    await expect(uploadPaymentReceipt(client, input)).resolves.toBe("already_received");
  });
});
