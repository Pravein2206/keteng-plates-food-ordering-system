import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import RiderPage from "./page";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(url); },
  useRouter: () => ({}),
}));

test.each([
  { data: { user: null }, error: null },
  { data: { user: { id: "expired", app_metadata: { role: "rider" } } }, error: new Error("Expired") },
  { data: { user: { id: "staff", app_metadata: { role: "staff" } } }, error: null },
])("redirects an unauthorised page request to rider login", async (session) => {
  getUser.mockResolvedValue(session);
  await expect(RiderPage()).rejects.toThrow("/rider/login");
});

test("renders the search page for a verified rider", async () => {
  getUser.mockResolvedValue({ data: { user: { id: "rider", app_metadata: { role: "rider" } } }, error: null });
  render(await RiderPage());
  expect(screen.getByRole("textbox", { name: "Order reference" })).toBeDefined();
});
