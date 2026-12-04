import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ORDERS_CHECK_MS, StaffOrdersToolbar, staffOrdersHref } from "./StaffOrdersToolbar";

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh }) }));

let fetchMock: ReturnType<typeof vi.fn>;
const respondWith = (fingerprint: string) => fetchMock.mockResolvedValue(Response.json({ fingerprint }));

function renderToolbar(status?: "pending_review") {
  return render(
    <StaffOrdersToolbar
      date="2026-12-05"
      today="2026-12-05"
      status={status}
      fingerprint="1:pending_review::"
      loadedAt="2026-12-05T06:51:00.000Z"
    />,
  );
}

async function waitOneCheck() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ORDERS_CHECK_MS);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  push.mockClear();
  replace.mockClear();
  refresh.mockClear();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("staffOrdersHref", () => {
  test("leaves today out of the link and keeps the status", () => {
    expect(staffOrdersHref("2026-12-05", "2026-12-05")).toBe("/staff/orders");
    expect(staffOrdersHref("2026-12-05", "2026-12-05", "verified")).toBe("/staff/orders?status=verified");
    expect(staffOrdersHref("2026-12-04", "2026-12-05", "verified")).toBe(
      "/staff/orders?date=2026-12-04&status=verified",
    );
  });
});

describe("StaffOrdersToolbar", () => {
  test("shows when the list was loaded", () => {
    renderToolbar();
    expect(screen.getByText(/Last updated 2:51/)).toBeDefined();
  });

  test("a background check that finds new orders offers Show latest, without changing the list", async () => {
    respondWith("2:awaiting_receipt::|1:pending_review::");
    renderToolbar("pending_review");
    await waitOneCheck();

    expect(fetchMock).toHaveBeenCalledWith("/api/staff/orders?date=2026-12-05&status=pending_review", {
      cache: "no-store",
    });
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show latest" }));
    expect(refresh).toHaveBeenCalled();
  });

  test("no bar when nothing changed", async () => {
    respondWith("1:pending_review::");
    renderToolbar();
    await waitOneCheck();
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.queryByText("New orders or changes.")).toBeNull();
  });

  test("coming back to the tab checks straight away but only shows the bar", async () => {
    respondWith("3:awaiting_receipt::|1:pending_review::");
    renderToolbar();
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByText("New orders or changes.")).toBeDefined();
    expect(refresh).not.toHaveBeenCalled();
  });

  test("Refresh now reloads the list", () => {
    renderToolbar();
    fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
    expect(refresh).toHaveBeenCalled();
  });

  test("sends staff to sign in again when their session has ended", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "x" }, { status: 401 }));
    renderToolbar();
    await waitOneCheck();
    expect(replace).toHaveBeenCalledWith("/staff/login");
  });

  test("picking an earlier day keeps the status filter; later days are not allowed", () => {
    renderToolbar("pending_review");
    const input = screen.getByLabelText("Day");
    expect(input.getAttribute("max")).toBe("2026-12-05");
    fireEvent.change(input, { target: { value: "2026-12-04" } });
    expect(push).toHaveBeenCalledWith("/staff/orders?date=2026-12-04&status=pending_review");
  });
});
