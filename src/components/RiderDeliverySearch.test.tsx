import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { RiderDeliverySearch } from "./RiderDeliverySearch";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const delivery = { reference: "0001", address: "12 Test Street, Unit 3", batch: "Lunch 1", fulfillmentStatus: "not_started" };
const fetchMock = vi.fn();
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const enter = (value: string) => fireEvent.change(screen.getByRole("textbox", { name: "Order reference" }), { target: { value } });

beforeEach(() => {
  replace.mockReset();
  fetchMock.mockReset().mockResolvedValue(Response.json(delivery));
  vi.stubGlobal("fetch", fetchMock);
  render(<RiderDeliverySearch />);
});
afterEach(() => vi.unstubAllGlobals());

async function search(reference = "0001") {
  enter(reference);
  await act(async () => { click("Search"); });
}

describe("RiderDeliverySearch", () => {
  test.each(["0001", "10000", "KP-TEST-2345-ABCD"])("shows exactly %s, the destination, batch and status", async (reference) => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...delivery, reference }));
    await search(reference);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ reference });
    expect(screen.getByRole("article", { name: reference })).toBeDefined();
    expect(screen.getByText(delivery.address)).toBeDefined();
    expect(screen.getByText(delivery.batch)).toBeDefined();
    expect(screen.getByText("Awaiting dispatch")).toBeDefined();
    expect(screen.getByRole("button", { name: "Mark Delivering" })).toBeDefined();
  });

  test("rejects incomplete codes and clears previous results before a new request finishes", async () => {
    await search();
    enter("000");
    click("Search");
    expect(screen.getByRole("alert").textContent).toContain("full reference");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(screen.queryByRole("article")).toBeNull();
    await search();
    const pending = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(pending.promise);
    click("Search");
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getByRole("button", { name: "Searching…" }).hasAttribute("disabled")).toBe(true);
    await act(async () => { pending.resolve(Response.json({ error: "No matching delivery found." }, { status: 404 })); });
    expect(screen.getByRole("status").textContent).toContain("No matching delivery found");
    expect(screen.queryByRole("article")).toBeNull();
  });

  test("retries a failed search and shows a rate limit without exposing earlier results", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await search();
    expect(screen.getByRole("alert").textContent).toContain("try again");
    await act(async () => { click("Search"); });
    expect(screen.getByRole("article")).toBeDefined();
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Too many requests." }, { status: 429 }));
    await act(async () => { click("Search"); });
    expect(screen.getByRole("alert").textContent).toContain("Too many requests.");
    expect(screen.queryByRole("article")).toBeNull();
  });

  test("requires a second, explicit action to complete the displayed delivery", async () => {
    await search();
    fetchMock.mockResolvedValueOnce(Response.json({ ...delivery, fulfillmentStatus: "delivering" }));
    await act(async () => { click("Mark Delivering"); });
    expect(screen.getByRole("status").textContent).toBe("Delivering");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ reference: "0001", nextStatus: "delivering", confirmed: false });
    click("Mark Delivered");
    expect(screen.getByText(/Confirm that order 0001/)).toBeDefined();
    click("Cancel");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    click("Mark Delivered");
    fetchMock.mockResolvedValueOnce(Response.json({ ...delivery, fulfillmentStatus: "delivered" }));
    await act(async () => { click("Confirm delivery"); });
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ reference: "0001", nextStatus: "delivered", confirmed: true });
    expect(screen.getByRole("status").textContent).toBe("Delivered");
    expect(screen.queryByRole("button", { name: /Mark|Confirm/ })).toBeNull();
  });

  test("blocks duplicate actions and keeps the last confirmed state on an update conflict", async () => {
    await search();
    const pending = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(pending.promise);
    click("Mark Delivering");
    expect(screen.getByRole("button", { name: "Updating…" }).hasAttribute("disabled")).toBe(true);
    click("Updating…");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => { pending.resolve(Response.json({ error: "Search again." }, { status: 409 })); });
    expect(screen.getByRole("alert").textContent).toBe("Search again.");
    expect(screen.getByRole("status").textContent).toBe("Awaiting dispatch");
    expect(screen.getByRole("article", { name: "0001" })).toBeDefined();
  });

  test("retains the last confirmed status after a failed completion and asks again before retry", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...delivery, fulfillmentStatus: "out_for_delivery" }));
    await search();
    click("Mark Delivered");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { click("Confirm delivery"); });
    expect(screen.getByRole("status").textContent).toBe("Delivering");
    expect(screen.getByRole("button", { name: "Mark Delivered" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Confirm delivery" })).toBeNull();
  });

  test("hides the destination when the assignment is revoked", async () => {
    await search();
    fetchMock.mockResolvedValueOnce(Response.json({ error: "No matching delivery found." }, { status: 404 }));
    await act(async () => { click("Mark Delivering"); });
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("No matching delivery found");
  });

  test("removes private details and prompts for login if a session expires during an action", async () => {
    await search();
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Expired" }, { status: 401 }));
    await act(async () => { click("Mark Delivering"); });
    expect(replace).toHaveBeenCalledWith("/rider/login");
    expect(screen.queryByText(delivery.address)).toBeNull();
  });
});
