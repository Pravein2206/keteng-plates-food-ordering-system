import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OrderPdfButton } from "./OrderPdfButton";

const saveFile = vi.fn();
vi.mock("@/lib/save-file", () => ({ saveFile: (...args: unknown[]) => saveFile(...args) }));
const fetchMock = vi.fn();
beforeEach(() => {
  saveFile.mockReset().mockResolvedValue("saved");
  fetchMock.mockReset().mockImplementation(async () => new Response("%PDF-", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

test("customer: sends the token in the body, not the address, and can retry after a failure", async () => {
  const token = "c".repeat(64);
  fetchMock.mockRejectedValueOnce(new TypeError("offline"));
  render(<OrderPdfButton reference="KP-TEST" customerAccessToken={token} className="" />);
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");

  fireEvent.click(screen.getByRole("button", { name: "Try PDF again" }));
  await waitFor(() => expect(saveFile).toHaveBeenCalledWith(expect.anything(), "keteng-plates-KP-TEST.pdf"));
  expect(fetchMock.mock.calls.every(([url]) => url === "/api/orders/summary")).toBe(true);
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ reference: "KP-TEST", customerAccessToken: token });
});

test("staff: an expired session shows a sign-in link and saves nothing", async () => {
  fetchMock.mockResolvedValue(Response.json({ error: "Please sign in as staff again." }, { status: 401 }));
  render(<OrderPdfButton reference="KP-TEST" orderId={7} className="" />);
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  expect((await screen.findByRole("link", { name: "Sign in" })).getAttribute("href")).toBe("/staff/login");
  expect(fetchMock.mock.calls[0][0]).toBe("/api/staff/orders/7/summary");
  expect(saveFile).not.toHaveBeenCalled();
});
