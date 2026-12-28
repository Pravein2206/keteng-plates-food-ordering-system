import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CustomerOrderTrackingError,
  getCustomerOrderTracking,
} from "@/lib/supabase/customer-order-tracking-store";

const reference = "KP-TEST-2345-ABCD";
const customerAccessToken = "c".repeat(64);

function fakeClient(response: { data?: unknown; error?: { code?: string; message: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({
    data: response.data ?? null,
    error: response.error ?? null,
  });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("getCustomerOrderTracking", () => {
  test.each(["KP-TEST-2345-ABCD", "0001", "10000"])("sends the reference and raw capability only as RPC arguments and returns a minimal status DTO for %s", async (reference) => {
    const { client, rpc } = fakeClient({
      data: [
        {
          payment_status: "verified",
          fulfillment_status: "preparing",
          rejection_reason: null,
          rejection_note: null,
          can_upload_receipt: false,
          customer_full_name: "Private customer",
          delivery_address: "Private address",
          receipt_path: "private/receipt.png",
          customer_access_token: customerAccessToken,
        },
      ],
    });

    const tracking = await getCustomerOrderTracking(client, reference, customerAccessToken);
    expect(tracking).toEqual({
      paymentStatus: "verified",
      fulfillmentStatus: "preparing",
      rejectionReason: null,
      rejectionNote: null,
      canUploadReceipt: false,
    });
    expect(rpc).toHaveBeenCalledWith("get_customer_order_tracking", {
      p_order_reference: reference,
      p_customer_access_token: customerAccessToken,
    });
    expect(JSON.stringify(tracking)).not.toMatch(
      /customer_full_name|phone_number|delivery_address|receipt_path|payment_reference|customer_access_token|Private customer|Private address|private\/receipt/,
    );
  });

  test.each(["delivering", "delivered", "ready_for_delivery", "out_for_delivery", "received_by_customer"])(
    "accepts stored status %s for a sequential reference",
    async (status) => {
      const { client } = fakeClient({
        data: [{
          payment_status: "verified",
          fulfillment_status: status,
          rejection_reason: null,
          rejection_note: null,
          can_upload_receipt: false,
        }],
      });
      await expect(getCustomerOrderTracking(client, "0001", customerAccessToken)).resolves.toMatchObject({
        fulfillmentStatus: status,
      });
    },
  );

  test("returns no data for a token that does not match an order", async () => {
    const { client, rpc } = fakeClient({ data: [] });
    await expect(getCustomerOrderTracking(client, reference, customerAccessToken)).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledOnce();
  });

  test("preserves token-protected payment and receipt upload before migration 0009 is available", async () => {
    const { client, rpc } = fakeClient({
      data: [{ payment_status: "rejected", rejection_reason: "wrong_amount", rejection_note: null, can_upload_receipt: true }],
    });
    rpc.mockResolvedValueOnce({ error: { code: "PGRST202", message: "Function not in the schema cache" } });

    await expect(getCustomerOrderTracking(client, reference, customerAccessToken)).resolves.toEqual({
      paymentStatus: "rejected",
      rejectionReason: "wrong_amount",
      rejectionNote: null,
      canUploadReceipt: true,
      fulfillmentStatus: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "get_customer_payment_status", {
      p_order_reference: reference,
      p_customer_access_token: customerAccessToken,
    });
  });

  test("rejects partial references before making a database request", async () => {
    const { client, rpc } = fakeClient({});
    await expect(getCustomerOrderTracking(client, "001", customerAccessToken)).rejects.toBeInstanceOf(
      CustomerOrderTrackingError,
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects malformed tokens before making a database request", async () => {
    const { client, rpc } = fakeClient({});
    await expect(getCustomerOrderTracking(client, reference, "bad")).rejects.toBeInstanceOf(
      CustomerOrderTrackingError,
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects unexpected statuses and database failures", async () => {
    const { client } = fakeClient({
      data: [
        {
          payment_status: "paid",
          fulfillment_status: "preparing",
          rejection_reason: null,
          rejection_note: null,
          can_upload_receipt: false,
        },
      ],
    });
    await expect(getCustomerOrderTracking(client, reference, customerAccessToken)).rejects.toBeInstanceOf(
      CustomerOrderTrackingError,
    );

    const failing = fakeClient({ error: { message: "no access" } });
    await expect(getCustomerOrderTracking(failing.client, reference, customerAccessToken)).rejects.toBeInstanceOf(
      CustomerOrderTrackingError,
    );
    expect(failing.rpc).toHaveBeenCalledOnce();
  });
});
