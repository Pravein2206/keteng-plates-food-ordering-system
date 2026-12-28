import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CartProvider } from "./CartProvider";
import { SiteHeader } from "./SiteHeader";

let pathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

function renderHeaderAt(path: string) {
  pathname = path;
  return render(
    <CartProvider>
      <SiteHeader />
    </CartProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("SiteHeader", () => {
  test("customer pages keep Home, Menu, Cart and Order now", () => {
    renderHeaderAt("/");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(nav.textContent).toMatch(/Home/);
    expect(nav.textContent).toMatch(/Menu/);
    expect(nav.textContent).toMatch(/Cart/);
    expect(nav.textContent).toMatch(/Order now/);
    expect(screen.queryByRole("navigation", { name: "Staff navigation" })).toBeNull();
  });

  test("staff pages show the staff links and Sign out instead", () => {
    renderHeaderAt("/staff/kitchen");
    const nav = screen.getByRole("navigation", { name: "Staff navigation" });
    expect(screen.getByRole("link", { name: "Orders" }).getAttribute("href")).toBe("/staff/orders");
    expect(screen.getByRole("link", { name: "Dispatch" }).getAttribute("href")).toBe("/staff/dispatch");
    expect(screen.getByRole("link", { name: "Kitchen" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Sales" }).getAttribute("href")).toBe("/staff/sales");
    expect(screen.getByRole("link", { name: "Menu" }).getAttribute("href")).toBe("/staff/menu");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeDefined();
    expect(nav.textContent).not.toMatch(/Order now/);
    expect(screen.queryByRole("navigation", { name: "Primary navigation" })).toBeNull();
    expect(screen.getByRole("link", { name: "Keteng Plates staff home" }).getAttribute("href")).toBe("/staff/orders");
  });

  test("rider pages have a separate header with no staff controls", () => {
    renderHeaderAt("/rider");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeDefined();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("link", { name: "Orders" })).toBeNull();
  });

  test("the staff sign-in page shows the logo only", () => {
    renderHeaderAt("/staff/login");
    expect(screen.getByRole("link", { name: "Keteng Plates staff home" })).toBeDefined();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });
});
