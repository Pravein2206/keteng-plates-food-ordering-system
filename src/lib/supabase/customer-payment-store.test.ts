import { describe, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CustomerPaymentStatusError,
  getCustomerPaymentStatus,
} from "@/lib/supabase/customer-payment-store";

const customerAccessToken = "c".repeat(64);

function fakeClient(response: { data?: unknown; error?: { message: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({
    data: response.data ?? null,
    error: response.error ?? null,
  });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("getCustomerPaymentStatus", () => {
  test.each(["KP-TEST-2345-ABCD", "0001", "10000"])("returns only authorized payment status and whether a receipt can be uploaded for %s", async (reference) => {
    const { client, rpc } = fakeClient({
      data: [
        {
          payment_status: "rejected",
          rejection_reason: "wrong_amount",
          rejection_note: null,
          can_upload_receipt: true,
        },
      ],
    });

    await expect(
      getCustomerPaymentStatus(client, reference, customerAccessToken),
    ).resolves.toEqual({
      paymentStatus: "rejected",
      rejectionReason: "wrong_amount",
      rejectionNote: null,
      canUploadReceipt: true,
    });
    expect(rpc).toHaveBeenCalledWith("get_customer_payment_status", {
      p_order_reference: reference,
      p_customer_access_token: customerAccessToken,
    });
  });

  test("returns no order details for an unauthorized token", async () => {
    const { client } = fakeClient({ data: [] });
    await expect(
      getCustomerPaymentStatus(client, "KP-TEST-2345-ABCD", customerAccessToken),
    ).resolves.toBeNull();
  });

  test("a stolen stored hash is sent as a candidate token and receives no access", async () => {
    const storedHash = createHash("sha256").update(customerAccessToken).digest("hex");
    const { client, rpc } = fakeClient({ data: [] });

    await expect(
      getCustomerPaymentStatus(client, "KP-TEST-2345-ABCD", storedHash),
    ).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledWith("get_customer_payment_status", {
      p_order_reference: "KP-TEST-2345-ABCD",
      p_customer_access_token: storedHash,
    });
  });

  test("rejects malformed tokens before making a database request", async () => {
    const { client, rpc } = fakeClient({});
    await expect(
      getCustomerPaymentStatus(client, "KP-TEST-2345-ABCD", "bad"),
    ).rejects.toBeInstanceOf(CustomerPaymentStatusError);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects unexpected database responses", async () => {
    const { client } = fakeClient({ data: [{ payment_status: "paid" }] });
    await expect(
      getCustomerPaymentStatus(client, "KP-TEST-2345-ABCD", customerAccessToken),
    ).rejects.toBeInstanceOf(CustomerPaymentStatusError);
  });
});
