import { beforeEach, expect, test, vi } from "vitest";
import { POST as riderLogin } from "./route";
import { POST as staffLogin } from "../../staff/login/route";

const signInWithPassword = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithPassword, signOut } }),
}));

function login() {
  return new Request("http://localhost/login", {
    method: "POST", body: JSON.stringify({ email: "test@example.org", password: "synthetic", role: "staff" }),
  });
}

beforeEach(() => vi.resetAllMocks());

test.each(["staff", "rider"])("only the matching login accepts a %s account", async (role) => {
  signInWithPassword.mockResolvedValue({ data: { user: { id: "id", app_metadata: { role } } }, error: null });
  const correct = role === "staff" ? staffLogin : riderLogin;
  const wrong = role === "staff" ? riderLogin : staffLogin;
  expect((await correct(login())).status).toBe(200);
  expect(signOut).not.toHaveBeenCalled();
  expect((await wrong(login())).status).toBe(403);
  expect(signOut).toHaveBeenCalledOnce();
});

test("rejects failed sign-in and spoofed role metadata", async () => {
  signInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: new Error("invalid") });
  expect((await riderLogin(login())).status).toBe(401);
  signInWithPassword.mockResolvedValueOnce({ data: { user: { id: "id", user_metadata: { role: "rider" } } }, error: null });
  expect((await riderLogin(login())).status).toBe(403);
  expect(signOut).toHaveBeenCalledOnce();
});
