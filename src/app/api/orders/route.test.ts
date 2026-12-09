import { beforeEach, describe, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { DELIVERY_BATCHES } from "@/lib/delivery-batches";
import { POST } from "./route";

const rpc = vi.fn();
const getDeliveryBatches = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));
vi.mock("@/lib/delivery-batch-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/delivery-batch-store")>()),
  getDeliveryBatches: (...args: unknown[]) => getDeliveryBatches(...args),
}));

const idempotencyKey = "0d4e4c04-9e0a-4a2d-8fe4-ef49ac7b7f04";
const customerAccessToken = "c".repeat(64);
const checkout = {
  items: [{ itemId: 7, quantity: 1 }],
  delivery: {
    fullName: "Test Customer",
    phoneNumber: "+60123456789",
    address: "12 Test Street",
    deliveryBatchId: "lunch-1",
  },
};

function request(accessToken?: string) {
  return new Request("http://localhost/api/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ ...checkout, ...(accessToken ? { customerAccessToken: accessToken } : {}) }),
  });
}

beforeEach(() => {
  rpc.mockReset();
  getDeliveryBatches.mockReset().mockResolvedValue(DELIVERY_BATCHES);
});

describe("POST /api/orders", () => {
  test("requires a raw customer access token before creating an order", async () => {
    const response = await POST(request());
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects malformed customer access tokens", async () => {
    const response = await POST(request("not-a-token"));
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("forwards the original token in the RPC body and does not return it", async () => {
    rpc.mockResolvedValue({
      data: [{ outcome: "created", order_reference: "KP-TEST-2345-ABCD", total_sen: 1700 }],
      error: null,
    });

    const response = await POST(request(customerAccessToken));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({
      reference: "KP-TEST-2345-ABCD",
      totalSen: 1700,
    });
    expect(rpc).toHaveBeenCalledWith(
      "submit_order_with_customer_access_token",
      expect.objectContaining({
        p_idempotency_key: idempotencyKey,
        p_customer_access_token: customerAccessToken,
      }),
    );
    expect(JSON.stringify(result)).not.toContain(customerAccessToken);
  });

  test("a stolen database hash cannot authorize order access by itself", async () => {
    const storedHash = createHash("sha256").update(customerAccessToken).digest("hex");
    rpc.mockResolvedValue({ data: null, error: { message: "Customer access is unavailable" } });

    const response = await POST(request(storedHash));
    expect(response.status).toBe(503);
    expect(rpc).toHaveBeenCalledWith(
      "submit_order_with_customer_access_token",
      expect.objectContaining({ p_customer_access_token: storedHash }),
    );
    expect(await response.text()).not.toContain(storedHash);
  });
});
