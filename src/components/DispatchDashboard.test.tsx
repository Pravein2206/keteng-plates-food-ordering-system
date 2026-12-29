import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { groupDispatchOrders, type DispatchOrder } from "@/lib/dispatch";
import { DispatchDashboard } from "./DispatchDashboard";
import DispatchError from "@/app/staff/dispatch/error";
import DispatchLoading from "@/app/staff/dispatch/loading";

const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));

const date = "2026-12-29";
const riders = [{ id: "rider-a", label: "Rider A" }, { id: "rider-b", label: "Rider B" }];
const order: DispatchOrder = {
  id: 1, reference: "0001", batchId: "lunch-1", batchLabel: "Lunch 1", address: "Unit 2",
  status: "not_started", createdAt: "2026-12-29T03:00:00Z", paymentStatus: "verified", riderId: null,
};
const other: DispatchOrder = { ...order, id: 2, reference: "KP-TEST-2345-ABCD", status: "out_for_delivery", riderId: "rider-a" };
const props = { date, today: date, riders, batches: groupDispatchOrders([order, other], date) };
const send = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", send);
  send.mockResolvedValue(Response.json({ ok: true }));
  return () => vi.unstubAllGlobals();
});

test("shows day, progress, saved references and assigned and unassigned orders", () => {
  render(<DispatchDashboard {...props} />);
  expect(screen.getByText("1 stop · 2 orders")).toBeDefined();
  expect(screen.getByText("Unit 2")).toBeDefined();
  expect(screen.getByText("Unassigned")).toBeDefined();
  expect(screen.getByText("Assigned to Rider A")).toBeDefined();
  expect(screen.getByText("Delivering")).toBeDefined();
  expect(screen.getByText("Awaiting dispatch")).toBeDefined();
  expect(screen.getByText("0001")).toBeDefined();
  expect(screen.getByText(other.reference)).toBeDefined();
  fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2026-12-28" } });
  expect(push).toHaveBeenCalledWith("/staff/dispatch?date=2026-12-28");
});

test.each([["Rider for this stop", "Assign group", "group"], ["Rider for KP-TEST-2345-ABCD", "Reassign order", "order"]])(
  "sends the selected %s with its expected state and refreshes", async (label, action, scope) => {
    render(<DispatchDashboard {...props} />);
    fireEvent.change(screen.getByLabelText(label), { target: { value: "rider-b" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: action })); });
    const body = JSON.parse(send.mock.calls[0][1].body);
    expect(body).toMatchObject({ scope, riderId: "rider-b", address: "Unit 2", date });
    expect(body.expected.map((item: { id: number }) => item.id)).toEqual(scope === "group" ? [1, 2] : [2]);
    expect(refresh).toHaveBeenCalledOnce();
  },
);

test("retains the current assignments on failure and refreshes on a conflict", async () => {
  render(<DispatchDashboard {...props} />);
  const stop = within(screen.getByRole("article"));
  fireEvent.change(stop.getByLabelText("Rider for this stop"), { target: { value: "rider-b" } });
  const button = stop.getByRole("button", { name: "Assign group" });
  send.mockRejectedValueOnce(new Error("network"));
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByRole("alert").textContent).toContain("try again");
  expect(refresh).not.toHaveBeenCalled();
  send.mockResolvedValueOnce(Response.json({ error: "Changed" }, { status: 409 }));
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByRole("alert").textContent).toBe("Changed");
  expect(refresh).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Assigned to Rider A")).toBeDefined();
});

test("distinguishes loading, an empty day and a retryable load error", () => {
  const retry = vi.fn();
  const { rerender } = render(<DispatchLoading />);
  expect(screen.getByRole("status").textContent).toContain("Loading");
  rerender(<DispatchDashboard {...props} batches={[]} />);
  expect(screen.getByRole("status").textContent).toContain("No verified orders");
  rerender(<DispatchError retry={retry} />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});
