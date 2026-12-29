import { beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "./route";
import { GET as receipt } from "../../staff/orders/[orderId]/receipt/route";
import { POST as review } from "../../staff/orders/[orderId]/payment-review/route";
import { POST as staffUpdate } from "../../staff/orders/[orderId]/fulfillment/route";

const getUser = vi.fn();
const rpc = vi.fn();
const from = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, rpc, from }),
}));

const rider = { id: "rider-id", app_metadata: { role: "rider" } };
const delivery = { reference: "0001", address: "Test Street", batch: "Lunch 1", fulfillmentStatus: "not_started" };

function post(body: unknown) {
  return POST(new Request("http://localhost/api/rider/deliveries", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: rider }, error: null });
});

describe("rider delivery requests", () => {
  test.each([
    { data: { user: null }, error: null },
    { data: { user: rider }, error: new Error("Expired") },
    { data: { user: { id: "staff", app_metadata: { role: "staff" } } }, error: null },
    { data: { user: { id: "guest", user_metadata: { role: "rider" }, app_metadata: {} } }, error: null },
  ])("denies search and update without a verified rider session", async (session) => {
    getUser.mockResolvedValue(session);
    expect((await post({ reference: "0001" })).status).toBe(401);
    expect((await post({ reference: "0001", nextStatus: "delivering" })).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("denies riders staff payment review, private receipt links and staff transitions", async () => {
    const ctx = { params: Promise.resolve({ orderId: "1" }) };
    const request = (body: unknown) => new Request("http://localhost/api/staff/orders/1", {
      method: "POST", body: JSON.stringify(body),
    });
    expect((await review(request({ action: "verify" }), ctx)).status).toBe(401);
    expect((await receipt(new Request("http://localhost/api/staff/orders/1/receipt"), ctx)).status).toBe(401);
    expect((await staffUpdate(request({ nextStatus: "delivering" }), ctx)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  test.each(["0001", "10000", "KP-TEST-2345-ABCD", "KP-0123456789ABCDEF0123456789ABCDEF"])(
    "uses the exact reference %s and exposes only delivery details", async (reference) => {
      rpc.mockResolvedValue({ data: { result: "found", ...delivery, reference, phone: "private", receipt_path: "private" } });
      const response = await post({ reference, rider_id: "other" });
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.json()).toEqual({ ...delivery, reference });
      expect(rpc).toHaveBeenCalledWith("rider_delivery", {
        p_reference: reference, p_next_status: null, p_confirmed: false,
      });
    },
  );

  test("rejects partial, numeric and malformed references and unconfirmed completion", async () => {
    for (const reference of ["000", "000%", "KP-", "0001/..", 1, null]) {
      expect((await post({ reference })).status).toBe(400);
    }
    for (const action of [{ nextStatus: "preparing" }, { nextStatus: "delivered" }, { nextStatus: "delivered", confirmed: "true" }]) {
      expect((await post({ reference: "0001", ...action })).status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects cross-site writes", async () => {
    const response = await POST(new Request("http://localhost/api/rider/deliveries", {
      method: "POST", headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "cross-site" },
      body: JSON.stringify({ reference: "0001", nextStatus: "delivering" }),
    }));
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test.each(["delivering", "delivered"])("confirms only a matching %s update", async (nextStatus) => {
    rpc.mockResolvedValue({ data: { result: "found", ...delivery, fulfillmentStatus: nextStatus } });
    const confirmed = nextStatus === "delivered";
    const response = await post({ reference: "0001", nextStatus, confirmed });
    expect(await response.json()).toEqual({ ...delivery, fulfillmentStatus: nextStatus });
    expect(rpc).toHaveBeenCalledWith("rider_delivery", {
      p_reference: "0001", p_next_status: nextStatus, p_confirmed: confirmed,
    });
  });

  test.each([["missing", 404], ["conflict", 409], ["limited", 429], ["invalid", 400]] as const)(
    "maps %s to %s without disclosing order information", async (result, status) => {
      rpc.mockResolvedValue({ data: { result, address: "private" } });
      const response = await post({ reference: "0001", nextStatus: "delivering" });
      expect(response.status).toBe(status);
      expect(await response.text()).not.toContain("private");
      if (status === 429) expect(response.headers.get("retry-after")).toBe("60");
    },
  );

  test("rejects mismatched results and hides provider errors", async () => {
    rpc.mockResolvedValueOnce({ data: { result: "found", ...delivery, reference: "0002" } });
    expect((await post({ reference: "0001" })).status).toBe(503);
    rpc.mockResolvedValueOnce({ data: { result: "found", ...delivery } });
    expect((await post({ reference: "0001", nextStatus: "delivering" })).status).toBe(503);
    rpc.mockResolvedValueOnce({ error: { code: "42501" } });
    expect((await post({ reference: "0001" })).status).toBe(401);
    rpc.mockRejectedValueOnce(new Error("private"));
    const response = await post({ reference: "0001" });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private");
  });
});
