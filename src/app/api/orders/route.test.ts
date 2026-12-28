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

function request(accessToken?: string, extra: object = {}) {
  return new Request("http://localhost/api/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ ...checkout, ...(accessToken ? { customerAccessToken: accessToken } : {}), ...extra }),
  });
}

beforeEach(() => {
  rpc.mockReset();
  getDeliveryBatches.mockReset().mockResolvedValue(DELIVERY_BATCHES);
});

describe("POST /api/orders", () => {
  test("asks the customer to check the new total when the price changed after checkout opened", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Order total changed" } });
    const response = await POST(request(customerAccessToken, { expectedTotalSen: 1700 }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "menu_changed", error: expect.stringContaining("prices have changed") });
    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      "submit_order_with_expected_total",
      expect.objectContaining({ p_expected_total_sen: 1700 }),
    );
  });

  test("keeps the same numeric reference on a retry after a price change", async () => {
    rpc.mockResolvedValueOnce({ data: [{ outcome: "created", order_reference: "0001", total_sen: 1700 }], error: null });
    rpc.mockResolvedValueOnce({ data: [{ outcome: "duplicate", order_reference: "0001", total_sen: 1700 }], error: null });
    for (const expectedTotalSen of [1700, 1900]) {
      const response = await POST(request(customerAccessToken, { expectedTotalSen }));
      expect(await response.json()).toMatchObject({ reference: "0001", totalSen: 1700 });
      expect(rpc).toHaveBeenLastCalledWith("submit_order_with_expected_total", expect.objectContaining({
        p_idempotency_key: idempotencyKey, p_customer_access_token: customerAccessToken, p_expected_total_sen: expectedTotalSen,
      }));
    }
  });

  test("still takes orders when migration 0011 is not applied yet", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    rpc.mockResolvedValueOnce({
      data: [{ outcome: "created", order_reference: "KP-TEST-2345-ABCD", total_sen: 1700 }],
      error: null,
    });
    expect((await POST(request(customerAccessToken, { expectedTotalSen: 1700 }))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("submit_order_with_customer_access_token", expect.anything());
  });

  test("rejects an expected total that is not a whole number", async () => {
    expect((await POST(request(customerAccessToken, { expectedTotalSen: "1700" }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("says an item sold out instead of asking the customer to retry", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "An order item is missing or unavailable" } });
    const response = await POST(request(customerAccessToken, { expectedTotalSen: 1700 }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "menu_changed", error: expect.stringContaining("sold out") });
  });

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
