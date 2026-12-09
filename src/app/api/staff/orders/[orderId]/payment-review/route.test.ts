import { beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "./route";

const getUser = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}));

function post(orderId: string, body: unknown) {
  const request = new Request(`http://localhost/api/staff/orders/${orderId}/payment-review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ orderId }) });
}

const asStaff = () =>
  getUser.mockResolvedValue({ data: { user: { id: "s", app_metadata: { role: "staff" } } }, error: null });

beforeEach(() => {
  getUser.mockReset();
  rpc.mockReset();
});

describe("POST payment-review", () => {
  test("rejects a bad order id", async () => {
    expect((await post("abc", { action: "verify" })).status).toBe(404);
  });

  test("rejects an invalid body before touching the database", async () => {
    const response = await post("7", { action: "reject", reason: "other" });
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("refuses users who are not staff", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "c", app_metadata: {} } }, error: null });
    expect((await post("7", { action: "verify" })).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("saves a staff decision", async () => {
    asStaff();
    rpc.mockResolvedValue({ data: "verified", error: null });
    const response = await post("7", { action: "verify" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ paymentStatus: "verified" });
  });

  test("returns 409 when the payment was already changed", async () => {
    asStaff();
    rpc.mockResolvedValue({ data: null, error: { message: "Payment status changed" } });
    expect((await post("7", { action: "verify" })).status).toBe(409);
  });
});
