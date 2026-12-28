import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { CartView } from "@/components/CartView";
import { saveCart, loadCart } from "@/lib/cart-storage";
import { DELIVERY_BATCHES } from "@/lib/delivery-batches";
import { testMain, testMain2, testMenuItems, testSoldOut } from "@/test/menu-fixtures";
import { renderWithCart } from "@/test/render-with-cart";
import { loadSavedOrder, PENDING_ORDER_STORAGE_KEY } from "@/lib/pending-order";
import { CheckoutView } from "./CheckoutView";

const routerReplace = vi.fn();
const routerRefresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: routerReplace, refresh: routerRefresh }) }));

const initialNow = "2026-11-18T00:00:00.000Z";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  routerReplace.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function startWith(lines: { itemId: number; quantity: number }[]) {
  saveCart(localStorage, lines);
  return renderWithCart(
    <CheckoutView
      menuItems={testMenuItems}
      deliveryBatches={DELIVERY_BATCHES}
      initialNow={initialNow}
    />,
  );
}

// There are two: one for computers and one fixed to the bottom on phones. CSS shows one of them.
const placeOrderButton = () => screen.getAllByRole("button", { name: /Place order|Submitting/ })[0];

describe("CheckoutView", () => {
  test("blocks an empty cart and links back to the menu", () => {
    startWith([]);

    expect(screen.getByText(/Your cart is empty/)).toBeDefined();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to menu" }).getAttribute("href")).toBe("/");
  });

  test("shows the cart subtotal, one delivery fee, total, and all four batches", () => {
    startWith([
      { itemId: testMain.id, quantity: 1 },
      { itemId: testMain2.id, quantity: 1 },
    ]);

    const totalRow = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
    expect(totalRow("Food subtotal")).toBe("RM23.00");
    expect(totalRow("Delivery fee")).toBe("RM2.00");
    expect(totalRow("Total")).toBe("RM25.00");
    expect(screen.getByRole("radio", { name: /Lunch 1/ })).toBeDefined();
    expect(screen.getByRole("radio", { name: /Lunch 2/ })).toBeDefined();
    expect(screen.getByRole("radio", { name: /Dinner 1/ })).toBeDefined();
    expect(screen.getByRole("radio", { name: /Dinner 2/ })).toBeDefined();
  });

  test("shows required-field errors, goes to the first one and sends nothing", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    startWith([{ itemId: testMain.id, quantity: 1 }]);
    fireEvent.click(screen.getByRole("radio", { name: /Lunch 1/ }));
    fireEvent.click(placeOrderButton());

    expect(screen.getByText("Enter your full name.")).toBeDefined();
    expect(screen.getByText("Enter a valid Malaysian phone number.")).toBeDefined();
    expect(screen.getByText("Enter your delivery address.")).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText("Full name"));
    expect(fetch).not.toHaveBeenCalled();
  });

  test("one tap places the order; the total is on the button and Enter does nothing", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ error: "Down." }, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    startWith([{ itemId: testMain.id, quantity: 1 }]);
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Nur Aisyah Ahmad" },
    });
    fireEvent.change(screen.getByLabelText("Malaysian phone number"), {
      target: { value: "012-345 6789" },
    });
    fireEvent.change(screen.getByLabelText("Delivery address"), {
      target: { value: "12 Jalan Mawar, Kuala Lumpur" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /Lunch 1/ }));

    expect(screen.queryByRole("button", { name: /review/i })).toBeNull();
    expect(placeOrderButton().textContent).toBe("Place order · RM17.00");
    fireEvent.submit(screen.getByLabelText("Full name").closest("form")!);
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(placeOrderButton());
    fireEvent.click(placeOrderButton());
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(fetch).toHaveBeenCalledOnce();
    expect(screen.getByLabelText<HTMLTextAreaElement>("Delivery address").value).toBe(
      "12 Jalan Mawar, Kuala Lumpur",
    );
    expect(screen.getAllByText("Lunch 1").length).toBeGreaterThan(0);
  });

  test("confirms only after persistence succeeds and reuses the same key on retry", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { error: "We could not confirm that your order was saved." },
          { status: 503 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json(
          { reference: "KP-SAVED-REFERENCE", totalSen: 1700, duplicate: true },
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetch);
    startWith([{ itemId: testMain.id, quantity: 1 }]);

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Test Customer" },
    });
    fireEvent.change(screen.getByLabelText("Malaysian phone number"), {
      target: { value: "012-345 6789" },
    });
    fireEvent.change(screen.getByLabelText("Delivery address"), {
      target: { value: "12 Test Street, Kuala Lumpur" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /Lunch 1/ }));
    fireEvent.click(placeOrderButton());

    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByText("Order submitted")).toBeNull();
    expect(loadCart(localStorage)).toEqual([{ itemId: testMain.id, quantity: 1 }]);
    const firstRequestKey = fetch.mock.calls[0][1].headers["Idempotency-Key"];
    const firstRequestBody = JSON.parse(fetch.mock.calls[0][1].body as string) as Record<string, unknown>;
    const firstCustomerAccessToken = firstRequestBody.customerAccessToken;

    await act(async () => {
      fireEvent.click(placeOrderButton());
    });

    expect(await screen.findByText("Order placed. Opening payment…")).toBeDefined();
    expect(fetch.mock.calls[1][1].headers["Idempotency-Key"]).toBe(firstRequestKey);
    expect(fetch.mock.calls[1][1].headers).not.toHaveProperty("X-Customer-Access-Token");
    expect(JSON.parse(fetch.mock.calls[1][1].body as string).customerAccessToken).toBe(firstCustomerAccessToken);
    expect(loadCart(localStorage)).toEqual([]);
    // US05: the order is saved on this phone before moving to the payment page.
    expect(loadSavedOrder(localStorage)).toMatchObject({
      reference: "KP-SAVED-REFERENCE",
      totalSen: 1700,
      batchLabel: "Lunch 1",
      items: [{ name: `${testMain.code} ${testMain.name}`, quantity: 1 }],
      paymentStatus: "awaiting_receipt",
      customerAccessToken: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(firstCustomerAccessToken).toBe(loadSavedOrder(localStorage)?.customerAccessToken);
    expect(routerReplace).toHaveBeenCalledWith("/payment");
  });

  test("a missing batch is explained above the choices", () => {
    startWith([{ itemId: testMain.id, quantity: 1 }]);
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test Customer" } });
    fireEvent.change(screen.getByLabelText("Malaysian phone number"), { target: { value: "012-345 6789" } });
    fireEvent.change(screen.getByLabelText("Delivery address"), { target: { value: "12 Test Street" } });
    fireEvent.click(placeOrderButton());

    const error = screen.getByRole("alert");
    expect(error.textContent).toBe("Choose an available delivery batch.");
    const firstBatch = screen.getByRole("radio", { name: /Lunch 1/ });
    expect(error.compareDocumentPosition(firstBatch)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Delivery batch" }));
  });

  test("a menu change during checkout loads the new prices and shows them before the customer orders again", async () => {
    const fetch = vi.fn().mockResolvedValue(
      Response.json({ error: "Menu prices have changed.", code: "menu_changed" }, { status: 409 }),
    );
    vi.stubGlobal("fetch", fetch);
    startWith([{ itemId: testMain.id, quantity: 1 }]);
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test Customer" } });
    fireEvent.change(screen.getByLabelText("Malaysian phone number"), { target: { value: "012-345 6789" } });
    fireEvent.change(screen.getByLabelText("Delivery address"), { target: { value: "12 Test Street" } });
    fireEvent.click(screen.getByRole("radio", { name: /Lunch 1/ }));
    fireEvent.click(placeOrderButton());

    expect((await screen.findByRole("alert")).textContent).toBe("Menu prices have changed.");
    expect(JSON.parse(fetch.mock.calls[0][1].body).expectedTotalSen).toBe(1700);
    expect(routerRefresh).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
    expect(loadCart(localStorage)).toEqual([{ itemId: testMain.id, quantity: 1 }]);
  });

  test("stays on the payment step here when the phone cannot save the order", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ reference: "KP-SAVED-REFERENCE", totalSen: 1700, duplicate: false }),
      ),
    );
    const realSetItem = Storage.prototype.setItem;
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === PENDING_ORDER_STORAGE_KEY) throw new Error("QuotaExceededError");
      realSetItem.call(this, key, value);
    });
    startWith([{ itemId: testMain.id, quantity: 1 }]);

    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test Customer" } });
    fireEvent.change(screen.getByLabelText("Malaysian phone number"), { target: { value: "012-345 6789" } });
    fireEvent.change(screen.getByLabelText("Delivery address"), { target: { value: "12 Test Street" } });
    fireEvent.click(screen.getByRole("radio", { name: /Lunch 1/ }));
    await act(async () => {
      fireEvent.click(placeOrderButton());
    });

    expect(await screen.findByText("KP-SAVED-REFERENCE")).toBeDefined();
    expect(screen.getByText(/could not save this order on your phone/)).toBeDefined();
    expect(routerReplace).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  test("prevents checkout when a cart item has sold out", () => {
    startWith([
      { itemId: testMain.id, quantity: 1 },
      { itemId: testSoldOut.id, quantity: 1 },
    ]);

    expect(screen.getByRole("alert").textContent).toContain("Some items have sold out");
    expect(screen.queryByRole("button", { name: /Place order/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Review your cart" }).getAttribute("href")).toBe(
      "/cart",
    );
  });

  test("keeps cart selections when returning from checkout to the cart", () => {
    const lines = [
      { itemId: testMain.id, quantity: 2 },
      { itemId: testMain2.id, quantity: 1 },
    ];
    const checkout = startWith(lines);

    expect(screen.getByText("Test Rice Set").closest("li")?.textContent).toContain("× 2");
    expect(loadCart(localStorage)).toEqual(lines);
    checkout.unmount();
    renderWithCart(<CartView menuItems={testMenuItems} />);

    expect(screen.getByText("2 × RM15.00")).toBeDefined();
    expect(screen.getByText("1 × RM8.00")).toBeDefined();
  });
});
