import { beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "./route";

const getUser = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}));

function post(orderId: string, body: unknown) {
  const request = new Request(`http://localhost/api/staff/orders/${orderId}/fulfillment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ orderId }) });
}

const asStaff = () =>
  getUser.mockResolvedValue({ data: { user: { id: "staff-id", app_metadata: { role: "staff" } } }, error: null });

beforeEach(() => {
  getUser.mockReset();
  rpc.mockReset();
});

describe("POST /api/staff/orders/:orderId/fulfillment", () => {
  test("rejects invalid order ids and statuses before calling the database", async () => {
    expect((await post("0", { nextStatus: "delivering" })).status).toBe(404);
    asStaff();
    for (const nextStatus of ["not_started", "preparing", "ready_for_delivery", "out_for_delivery", "received_by_customer", "", null]) {
      expect((await post("12", { nextStatus })).status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  test.each([
    { data: { user: null }, error: new Error("signed out") },
    { data: { user: { id: "customer", app_metadata: {}, user_metadata: { role: "staff" } } }, error: null },
  ])("rejects non-staff callers", async (authResult) => {
    getUser.mockResolvedValue(authResult);
    expect((await post("12", { nextStatus: "delivering" })).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  test.each(["delivering", "delivered"])("allows staff to request %s via the database RPC", async (nextStatus) => {
    asStaff();
    rpc.mockResolvedValue({ data: nextStatus, error: null });
    const response = await post("12", { nextStatus });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ fulfillmentStatus: nextStatus });
    expect(rpc).toHaveBeenCalledWith("advance_order_fulfillment", {
      p_order_id: 12,
      p_next_status: nextStatus,
    });
  });

  test.each(["Fulfillment status changed", "Order payment is not verified"])(
    "returns a conflict when the database reports %s",
    async (message) => {
      asStaff();
      rpc.mockResolvedValue({ data: null, error: { message } });
      expect((await post("12", { nextStatus: "delivering" })).status).toBe(409);
    },
  );
});
