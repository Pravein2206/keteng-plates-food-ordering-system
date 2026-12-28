import { describe, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RECEIPT_BUCKET, ReceiptUploadError, uploadPaymentReceipt } from "@/lib/supabase/receipt-store";

const uploadGrantId = "9a7c7f5e-7369-4c3b-8d3c-6cb2f786d2ef";
const customerAccessToken = "c".repeat(64);

function fakeClient(options: { uploadError?: boolean; grantError?: string; attachError?: string } = {}) {
  const upload = vi.fn().mockResolvedValue({ error: options.uploadError ? { message: "denied" } : null });
  const from = vi.fn().mockReturnValue({ upload });
  const rpc = vi.fn(async (...[name]: [string, Record<string, unknown>]) => {
    if (name === "create_customer_receipt_upload_grant") {
      return options.grantError
        ? { data: null, error: { message: options.grantError } }
        : { data: uploadGrantId, error: null };
    }
    return options.attachError
      ? { data: null, error: { message: options.attachError } }
      : { data: "pending_review", error: null };
  });
  return { client: { storage: { from }, rpc } as unknown as SupabaseClient, upload, from, rpc };
}

const input = {
  orderReference: "KP-TEST-2345-ABCD",
  paymentReference: "BANK1234",
  customerAccessToken,
  receipt: { file: new Blob(["x"], { type: "image/png" }), contentType: "image/png", extension: "png" },
};

describe("uploadPaymentReceipt", () => {
  test("creates a scoped grant, uploads privately, then attaches the initial receipt", async () => {
    const { client, from, upload, rpc } = fakeClient();
    await expect(uploadPaymentReceipt(client, input)).resolves.toBe("attached");

    expect(from).toHaveBeenCalledWith(RECEIPT_BUCKET);
    const [path, , options] = upload.mock.calls[0];
    expect(path).toMatch(
      /^KP-TEST-2345-ABCD\/9a7c7f5e-7369-4c3b-8d3c-6cb2f786d2ef\/[0-9a-f-]{36}\.png$/,
    );
    expect(path).not.toContain(customerAccessToken);
    expect(options).toEqual({ contentType: "image/png", upsert: false });
    expect(rpc.mock.calls[0]).toEqual([
      "create_customer_receipt_upload_grant",
      {
        p_order_reference: "KP-TEST-2345-ABCD",
        p_customer_access_token: customerAccessToken,
        p_file_extension: "png",
      },
    ]);
    expect(rpc.mock.calls[1]).toEqual([
      "attach_customer_payment_receipt",
      {
        p_order_reference: "KP-TEST-2345-ABCD",
        p_customer_access_token: customerAccessToken,
        p_upload_grant_id: uploadGrantId,
        p_receipt_path: path,
        p_payment_reference: "BANK1234",
      },
    ]);
  });

  test("preserves leading zeros in the storage folder and both RPCs", async () => {
    const { client, rpc, upload } = fakeClient();
    await uploadPaymentReceipt(client, { ...input, orderReference: "0001" });
    expect(upload.mock.calls[0][0]).toMatch(/^0001\//);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_order_reference: "0001" });
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_order_reference: "0001", p_payment_reference: "BANK1234" });
  });

  test("rejects path-like references before requesting a grant", async () => {
    const { client, rpc } = fakeClient();
    await expect(uploadPaymentReceipt(client, { ...input, orderReference: "0001/.." })).rejects.toBeInstanceOf(
      ReceiptUploadError,
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  test("does not upload when the customer token is unauthorized", async () => {
    const { client, upload, rpc } = fakeClient({ grantError: "Not allowed" });
    await expect(uploadPaymentReceipt(client, input)).rejects.toBeInstanceOf(ReceiptUploadError);
    expect(upload).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  test("does not accept a stolen stored hash as a customer token", async () => {
    const storedHash = createHash("sha256").update(customerAccessToken).digest("hex");
    const { client, upload, rpc } = fakeClient({ grantError: "Not allowed" });
    await expect(
      uploadPaymentReceipt(client, { ...input, customerAccessToken: storedHash }),
    ).rejects.toBeInstanceOf(ReceiptUploadError);
    expect(rpc).toHaveBeenCalledWith(
      "create_customer_receipt_upload_grant",
      expect.objectContaining({ p_customer_access_token: storedHash }),
    );
    expect(upload).not.toHaveBeenCalled();
  });

  test("rejects malformed tokens before requesting an upload grant", async () => {
    const { client, upload, rpc } = fakeClient();
    await expect(
      uploadPaymentReceipt(client, { ...input, customerAccessToken: "invalid" }),
    ).rejects.toBeInstanceOf(ReceiptUploadError);
    expect(rpc).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  test("explains the per-order upload-attempt limit without deleting receipt files", async () => {
    const { client, upload } = fakeClient({ grantError: "Receipt upload limit reached" });
    await expect(uploadPaymentReceipt(client, input)).rejects.toMatchObject({
      message: expect.stringMatching(/5 receipt upload attempts.*24 hours.*contact the shop/i),
    });
    expect(upload).not.toHaveBeenCalled();
  });

  test("does not attach anything when the storage upload fails", async () => {
    const { client, rpc } = fakeClient({ uploadError: true });
    await expect(uploadPaymentReceipt(client, input)).rejects.toBeInstanceOf(ReceiptUploadError);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  test("reuses the already uploaded file and grant when attaching fails", async () => {
    const first = fakeClient({ attachError: "network" });
    const error = await uploadPaymentReceipt(first.client, input).catch((caught) => caught);
    expect(error).toBeInstanceOf(ReceiptUploadError);
    const savedPath = (error as ReceiptUploadError).uploadedPath!;
    expect(savedPath).toMatch(/^KP-TEST-2345-ABCD\//);
    expect((error as ReceiptUploadError).uploadGrantId).toBe(uploadGrantId);

    const retry = fakeClient();
    await uploadPaymentReceipt(retry.client, {
      ...input,
      receipt: { existingPath: savedPath, uploadGrantId },
    });
    expect(retry.upload).not.toHaveBeenCalled();
    expect(retry.rpc).toHaveBeenCalledTimes(1);
    expect(retry.rpc.mock.calls[0][1]).toMatchObject({
      p_receipt_path: savedPath,
      p_upload_grant_id: uploadGrantId,
    });
  });

  test("reports changed payment status before uploading when the order is no longer eligible", async () => {
    const { client, upload } = fakeClient({ grantError: "Receipt upload is not available" });
    await expect(uploadPaymentReceipt(client, input)).resolves.toBe("status_changed");
    expect(upload).not.toHaveBeenCalled();
  });

  test.each(["Receipt already received", "Receipt upload is not available"])(
    "reports changed payment status when attaching returns %s",
    async (attachError) => {
      const { client } = fakeClient({ attachError });
      await expect(uploadPaymentReceipt(client, input)).resolves.toBe("status_changed");
    },
  );
});
