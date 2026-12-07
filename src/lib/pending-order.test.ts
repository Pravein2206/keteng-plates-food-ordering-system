import { describe, expect, test } from "vitest";
import {
  loadSavedOrder,
  PENDING_ORDER_MAX_AGE_MS,
  PENDING_ORDER_STORAGE_KEY,
  saveOrder,
  type SavedOrder,
} from "@/lib/pending-order";

const order: SavedOrder = {
  reference: "KP-TEST-2345-ABCD",
  totalSen: 1700,
  batchLabel: "Lunch 1",
  items: [{ name: "Test Rice", quantity: 1, lineTotalSen: 1500 }],
  placedAt: 1_000_000,
  paymentStatus: "awaiting_receipt",
  paymentReference: null,
  customerAccessToken: "a".repeat(64),
  rejectionReason: null,
  rejectionNote: null,
};

describe("saved order on this phone", () => {
  test("saves and loads the order", () => {
    expect(saveOrder(localStorage, order)).toBe(true);
    expect(loadSavedOrder(localStorage, order.placedAt + 60_000)).toEqual(order);
  });

  test("does not store personal details", () => {
    saveOrder(localStorage, order);
    const raw = localStorage.getItem(PENDING_ORDER_STORAGE_KEY) ?? "";
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(
      [
        "batchLabel",
        "customerAccessToken",
        "items",
        "paymentReference",
        "paymentStatus",
        "placedAt",
        "reference",
        "rejectionNote",
        "rejectionReason",
        "totalSen",
      ].sort(),
    );
  });

  test("keeps older saved orders readable without assigning them a credential", () => {
    const legacyOrder = {
      reference: order.reference,
      totalSen: order.totalSen,
      batchLabel: order.batchLabel,
      items: order.items,
      placedAt: order.placedAt,
      paymentStatus: order.paymentStatus,
      paymentReference: order.paymentReference,
    };
    localStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify(legacyOrder));

    expect(loadSavedOrder(localStorage, order.placedAt + 1)).toMatchObject({
      customerAccessToken: null,
      rejectionReason: null,
      rejectionNote: null,
    });
  });

  test("forgets an order older than 3 days", () => {
    saveOrder(localStorage, order);
    expect(loadSavedOrder(localStorage, order.placedAt + PENDING_ORDER_MAX_AGE_MS + 1)).toBeNull();
    expect(localStorage.getItem(PENDING_ORDER_STORAGE_KEY)).toBeNull();
  });

  test("ignores damaged or tampered data", () => {
    localStorage.setItem(PENDING_ORDER_STORAGE_KEY, "{not json");
    expect(loadSavedOrder(localStorage)).toBeNull();
    localStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify({ ...order, totalSen: -5 }));
    expect(loadSavedOrder(localStorage, order.placedAt)).toBeNull();
    localStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify({ ...order, reference: "<b>x</b>" }));
    expect(loadSavedOrder(localStorage, order.placedAt)).toBeNull();
  });

  test("works without storage (private browsing)", () => {
    expect(saveOrder(undefined, order)).toBe(false);
    expect(loadSavedOrder(undefined)).toBeNull();
  });

  test("reports failure when storage is full", () => {
    const fullStorage = {
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    } as unknown as Storage;
    expect(saveOrder(fullStorage, order)).toBe(false);
  });
});
