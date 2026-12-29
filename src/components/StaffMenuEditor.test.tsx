import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { testMain, testMain2 } from "@/test/menu-fixtures";
import { StaffMenuEditor } from "./StaffMenuEditor";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  render(<StaffMenuEditor categories={[{ id: 1, name: "Test Mains", kind: "main", items: [testMain, testMain2] }]} />);
});
afterEach(() => vi.unstubAllGlobals());

const priceBox = () => screen.getByLabelText<HTMLInputElement>(/price for Test Rice Set/, { selector: "input" });
const toggle = () => screen.getByRole("switch", { name: "Test Rice Set available" });
const savePrice = (text: string) => {
  fireEvent.change(priceBox(), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: /Save/ }));
};

describe("StaffMenuEditor", () => {
  test("shows each item's name, price and availability, and Save only after a price edit", () => {
    expect(screen.getByText("Test Noodles")).toBeDefined();
    expect(priceBox().value).toBe("15.00");
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
  });

  test("saves a price and confirms it", async () => {
    fetchMock.mockResolvedValue(Response.json({ item: { priceSen: 1650 } }));
    savePrice("16.5");
    expect(await screen.findByText("Saved. Test Rice Set is now RM16.50.")).toBeDefined();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/staff/menu/1");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ price: "16.5", expectedPriceSen: 1500 });
    expect(priceBox().value).toBe("16.50");
  });

  test("an invalid price is explained without sending anything", () => {
    savePrice("0");
    expect(screen.getByRole("alert").textContent).toContain("Test Rice Set: Enter a price above RM0");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("marks one item sold out", async () => {
    fetchMock.mockResolvedValue(Response.json({ item: { isAvailable: false } }));
    fireEvent.click(toggle());
    expect(await screen.findByText("Saved. Test Rice Set is now sold out.")).toBeDefined();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("switch", { name: "Test Noodles available" }).getAttribute("aria-checked")).toBe("true");
  });

  test("a failed change keeps the last saved availability and can be retried", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    fireEvent.click(toggle());
    expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    fetchMock.mockResolvedValue(Response.json({ item: { isAvailable: false } }));
    fireEvent.click(toggle());
    expect(await screen.findByText(/now sold out/)).toBeDefined();
  });

  test("a conflict names the item and shows the latest values", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "Someone else changed this item.", item: { priceSen: 1700, isAvailable: false } }, { status: 409 }),
    );
    savePrice("16");
    expect((await screen.findByRole("alert")).textContent).toContain("Test Rice Set: Someone else changed this item.");
    expect(priceBox().value).toBe("17.00");
    expect(toggle().getAttribute("aria-checked")).toBe("false");
  });

  test("an expired session links to sign-in", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "Please sign in as staff again." }, { status: 401 }));
    fireEvent.click(toggle());
    expect((await screen.findByRole("link", { name: "Sign in" })).getAttribute("href")).toBe("/staff/login");
  });
});
