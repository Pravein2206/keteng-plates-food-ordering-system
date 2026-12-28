import { beforeEach, describe, expect, test, vi } from "vitest";
import { PATCH } from "./route";

const rpc = vi.fn();
const getUser = vi.fn();
const maybeSingle = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc,
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));

const send = (body: unknown, itemId = "7") =>
  PATCH(new Request("http://localhost/api/staff/menu/7", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ itemId }),
  });
const signInAs = (role: string | null) =>
  getUser.mockResolvedValue({ data: { user: role === null ? null : { app_metadata: { role } } }, error: null });

const priceChange = { price: "8.50", expectedPriceSen: 800 };

beforeEach(() => {
  rpc.mockReset();
  maybeSingle.mockReset();
  signInAs("staff");
});

describe("PATCH /api/staff/menu/:itemId", () => {
  test.each([null, "customer", "rider"])("role %s cannot change the menu", async (role) => {
    signInAs(role);
    expect((await send(priceChange)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("saves a price in sen and returns only the price", async () => {
    rpc.mockResolvedValue({ data: 850, error: null });
    const response = await send(priceChange);
    expect(await response.json()).toEqual({ item: { priceSen: 850 } });
    expect(rpc).toHaveBeenCalledWith("set_menu_item_price", {
      p_item_id: 7,
      p_expected_price_sen: 800,
      p_price_sen: 850,
    });
  });

  test("saves availability on its own", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const response = await send({ isAvailable: false, expectedIsAvailable: true });
    expect(await response.json()).toEqual({ item: { isAvailable: false } });
    expect(rpc).toHaveBeenCalledWith("set_menu_item_availability", {
      p_item_id: 7,
      p_expected_is_available: true,
      p_is_available: false,
    });
  });

  test("refuses unexpected fields and bad item ids", async () => {
    expect((await send({ ...priceChange, name: "New" })).status).toBe(400);
    expect((await send(priceChange, "abc")).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("a conflict returns the latest values", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Menu item changed" } });
    maybeSingle.mockResolvedValue({ data: { price_sen: 900, is_available: false }, error: null });
    const response = await send(priceChange);
    expect(response.status).toBe(409);
    expect((await response.json()).item).toEqual({ priceSen: 900, isAvailable: false });
  });

  test.each([
    ["Menu item not found", undefined, 404],
    ["Not allowed", "42501", 401],
    ["connection lost", undefined, 503],
  ])("database error %s", async (message, code, status) => {
    rpc.mockResolvedValue({ data: null, error: { message, code } });
    expect((await send(priceChange)).status).toBe(status);
  });
});
