import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { KitchenTotals } from "@/lib/kitchen-totals";
import { BACKGROUND_CHECK_MS, KitchenTotalsView } from "./KitchenTotalsView";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

function totalsWith(riceQuantity: number): KitchenTotals {
  const section = (id: string, label: string) => ({
    id,
    label,
    verifiedOrders: riceQuantity > 0 ? 1 : 0,
    groups:
      riceQuantity > 0
        ? [
            {
              kind: "main" as const,
              label: "Mains",
              items: [{ menuItemId: 1, name: "Test Rice", quantity: riceQuantity }],
            },
          ]
        : [],
  });
  return {
    wholeDay: section("whole-day", "Whole day"),
    batches: [
      section("lunch-1", "Lunch 1 · 12:00 PM"),
      { ...section("lunch-2", "Lunch 2 · 2:00 PM"), groups: [], verifiedOrders: 0 },
    ],
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
const respondWith = (totals: KitchenTotals) => fetchMock.mockResolvedValue(Response.json({ totals }));

function renderView(totals = totalsWith(3)) {
  return render(
    <KitchenTotalsView
      date="2026-12-05"
      today="2026-12-05"
      initialTotals={totals}
      loadedAt="2026-12-05T06:51:00.000Z"
    />,
  );
}

const lunchOne = () => within(screen.getByRole("region", { name: "Lunch 1 · 12:00 PM" }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  push.mockClear();
  replace.mockClear();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("KitchenTotalsView", () => {
  test("shows paid quantities, batch time labels and empty batches", () => {
    renderView(totalsWith(3));
    expect(lunchOne().getByText("3")).toBeDefined();
    expect(within(screen.getByRole("region", { name: "Whole day" })).getByText("3 items to prepare")).toBeDefined();
    expect(screen.queryByText(/waiting for payment check/)).toBeNull();
    expect(screen.getByText("No paid orders for Lunch 2 · 2:00 PM yet.")).toBeDefined();
    expect(screen.getByText(/Last updated 2:51/)).toBeDefined();
  });

  test("shows the whole-day empty state", () => {
    renderView(totalsWith(0));
    expect(screen.getByText("No paid orders on this day.")).toBeDefined();
  });

  test("a background check never changes the numbers; it offers Show latest", async () => {
    respondWith(totalsWith(5));
    renderView();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKGROUND_CHECK_MS);
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/staff/kitchen?date=2026-12-05", { cache: "no-store" });
    expect(lunchOne().getByText("3")).toBeDefined();
    expect(screen.getByText("Totals have changed.")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Show latest" }));
    expect(lunchOne().getByText("5")).toBeDefined();
    expect(screen.queryByText("Totals have changed.")).toBeNull();
  });

  test("no bar when nothing changed", async () => {
    respondWith(totalsWith(3));
    renderView();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BACKGROUND_CHECK_MS);
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.queryByText("Totals have changed.")).toBeNull();
  });

  test("updates straight away when staff come back to the page", async () => {
    respondWith(totalsWith(7));
    renderView();
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(lunchOne().getByText("7")).toBeDefined();
  });

  test("Refresh now updates the numbers, and shows an error if it fails", async () => {
    respondWith(totalsWith(4));
    renderView();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
    });
    expect(lunchOne().getByText("4")).toBeDefined();

    fetchMock.mockResolvedValue(Response.json({ error: "x" }, { status: 503 }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
    });
    expect(screen.getByRole("alert").textContent).toMatch(/Could not refresh/);
    expect(lunchOne().getByText("4")).toBeDefined();
  });

  test("sends staff to sign in again when their session has ended", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "x" }, { status: 401 }));
    renderView();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
    });
    expect(replace).toHaveBeenCalledWith("/staff/login");
  });

  test("picking a past day opens it; days after today are not allowed", () => {
    renderView();
    const input = screen.getByLabelText("Day");
    expect(input.getAttribute("max")).toBe("2026-12-05");
    fireEvent.change(input, { target: { value: "2026-12-04" } });
    expect(push).toHaveBeenCalledWith("/staff/kitchen?date=2026-12-04");
  });
});
