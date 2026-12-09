import { describe, expect, test } from "vitest";
import { act, screen, within } from "@testing-library/react";
import { renderWithCart } from "@/test/render-with-cart";
import type { MenuCategory } from "@/types/menu";
import { MenuList } from "./MenuList";

// Fake test data only.
const categories: MenuCategory[] = [
  {
    id: 1,
    name: "Test Mains",
    kind: "main",
    items: [
      { id: 10, code: "T1", name: "Test Rice Set", priceSen: 800, isAvailable: true, categoryKind: "main" },
      { id: 11, code: "T2", name: "Test Noodles", priceSen: 900, isAvailable: false, categoryKind: "main" },
    ],
  },
  {
    id: 2,
    name: "Test Drinks",
    kind: "drink",
    items: [{ id: 20, code: "D1", name: "Test Tea", priceSen: 100, isAvailable: true, categoryKind: "drink" }],
  },
];

describe("MenuList", () => {
  test("shows each section heading with its items in order", () => {
    renderWithCart(<MenuList categories={categories} />);

    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Test Mains", "Test Drinks"]);

    const mains = screen.getByRole("region", { name: "Test Mains" });
    const names = within(mains)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(names[0]).toContain("Test Rice Set");
    expect(names[1]).toContain("Test Noodles");
  });

  test("marks only the sold-out item as 'Sold out'", () => {
    renderWithCart(<MenuList categories={categories} />);
    const soldOutLabels = screen.getAllByText("Sold out");
    expect(soldOutLabels).toHaveLength(1);
    expect(soldOutLabels[0].closest("li")?.textContent).toContain("Test Noodles");
  });

  test("uses concise category links while retaining the menu's full section names", () => {
    renderWithCart(<MenuList categories={[{ ...categories[0], name: "Set Nasi Berbukit + Ayam Beso" }]} />);
    const link = within(screen.getByRole("navigation", { name: "Menu categories" })).getByRole("link", { name: "Rice meals" });
    const section = screen.getByRole("region", { name: "Set Nasi Berbukit + Ayam Beso" });
    expect(link.getAttribute("href")).toBe(`#${section.id}`);
  });

  test("shows all six presentation dishes as rice-menu cards with photos", () => {
    renderWithCart(<MenuList categories={[{ ...categories[0], name: "Set Nasi Berbukit + Ayam Beso" }, categories[1]]} />);

    const riceMeals = within(screen.getByRole("region", { name: "Set Nasi Berbukit + Ayam Beso" }));
    const previews = riceMeals.getAllByText("Menu preview");
    expect(previews).toHaveLength(6);
    for (const preview of previews) {
      const card = within(preview.closest("li")!);
      expect(card.getByRole("img")).toBeDefined();
      expect(card.queryByRole("button")).toBeNull();
    }
    expect(within(screen.getByRole("region", { name: "Test Drinks" })).queryByText("Menu preview")).toBeNull();
  });

  test("uses the live price and ordering control when a preview code joins the catalog", () => {
    const liveDish = { ...categories[0].items[0], code: "M18", name: "Nasi Ayam Penyet Kremes", priceSen: 1200 };
    renderWithCart(<MenuList categories={[{ ...categories[0], name: "Set Nasi Berbukit + Ayam Beso", items: [liveDish] }]} />);

    expect(screen.getAllByRole("heading", { name: liveDish.name })).toHaveLength(1);
    expect(screen.getByText("RM12.00")).toBeDefined();
    expect(screen.getByRole("button", { name: `Add ${liveDish.name} to cart` })).toBeDefined();
    expect(screen.getAllByText("Menu preview")).toHaveLength(5);
  });

  test("marks the category selected by the URL hash as the current location", () => {
    const originalUrl = window.location.href;
    try {
      renderWithCart(<MenuList categories={categories} />);
      act(() => {
        window.history.replaceState(null, "", "#category-2");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      const nav = within(screen.getByRole("navigation", { name: "Menu categories" }));
      expect(nav.getByRole("link", { name: "Test Drinks", current: "location" })).toBeDefined();
      expect(nav.getByRole("link", { name: "Test Mains" }).hasAttribute("aria-current")).toBe(false);
    } finally {
      window.history.replaceState(null, "", originalUrl);
    }
  });

  test("shows an empty message when there are no items", () => {
    renderWithCart(<MenuList categories={[]} />);
    expect(screen.getByText(/No items on the menu right now/)).toBeDefined();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
