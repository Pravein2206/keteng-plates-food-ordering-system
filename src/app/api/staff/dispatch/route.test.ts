import { beforeEach, expect, test, vi } from "vitest";
import { POST } from "./route";
import { getStaffDispatch } from "@/lib/supabase/dispatch-store";
import { createClient } from "@/lib/supabase/server";

const getUser = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, rpc }) }));

const body = {
  date: "2026-12-29", batchId: "lunch-1", address: "Unit 2", scope: "group",
  riderId: "61035976-43c3-4013-80f4-164e76393a47",
  expected: [{ id: 7, riderId: null, status: "not_started" }],
};
const post = (value: unknown) => POST(new Request("http://localhost/api/staff/dispatch", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
}));

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "staff", app_metadata: { role: "staff" } } }, error: null });
  rpc.mockResolvedValue({ data: "assigned", error: null });
});

test.each([
  { data: { user: null }, error: null },
  { data: { user: { id: "rider", app_metadata: { role: "rider" } } }, error: null },
  { data: { user: { id: "staff", app_metadata: { role: "staff" } } }, error: new Error("expired") },
])("rejects unauthorised dispatch reads and assignments", async (auth) => {
  getUser.mockResolvedValue(auth);
  expect(await getStaffDispatch(await createClient(), body.date)).toBeNull();
  expect((await post(body)).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
});

test("loads one selected day and distinguishes failure from an empty list", async () => {
  rpc.mockResolvedValueOnce({ data: { orders: [], riders: [] }, error: null });
  const client = await createClient();
  expect(await getStaffDispatch(client, body.date)).toEqual({ batches: [], riders: [] });
  expect(rpc).toHaveBeenCalledWith("get_staff_dispatch", { p_date: body.date });
  rpc.mockResolvedValueOnce({ error: { message: "private" } });
  await expect(getStaffDispatch(client, body.date)).rejects.toThrow("Could not load dispatch.");
});

test.each(["group", "order"])("uses the selected scope and snapshot for %s", async scope => {
  const response = await post({ ...body, scope });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(rpc).toHaveBeenCalledWith("assign_dispatch_rider", {
    p_date: body.date, p_batch_id: body.batchId, p_address: body.address, p_rider_id: body.riderId,
    p_expected: body.expected, p_order_id: scope === "group" ? null : 7,
  });
});

test("rejects malformed assignments before calling the database", async () => {
  for (const bad of [{ date: "2026-02-30" }, { riderId: "bad" }, { scope: "all" }, { expected: [] },
    { expected: [{ id: 1, status: "delivering" }] }, { scope: "order", expected: [...body.expected, ...body.expected] }]) {
    expect((await post({ ...body, ...bad })).status).toBe(400);
  }
  expect(rpc).not.toHaveBeenCalled();
});

test.each(["conflict", "invalid_rider"])("reports %s without retrying the write", async data => {
  rpc.mockResolvedValue({ data, error: null });
  expect((await post(body)).status).toBe(409);
  expect(rpc).toHaveBeenCalledOnce();
});
