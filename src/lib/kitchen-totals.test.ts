import { describe, expect, test } from "vitest";
import { buildKitchenTotals, type KitchenMenuInfo, type KitchenOrderRow } from "@/lib/kitchen-totals";

const batches = [
  { id: "lunch-1", label: "Lunch 1" },
  { id: "lunch-2", label: "Lunch 2" },
  { id: "dinner-1", label: "Dinner 1" },
  { id: "dinner-2", label: "Dinner 2" },
];

// Synthetic menu: 1-2 mains, 3 add-on, 4 drink.
const menuInfo: KitchenMenuInfo = new Map([
  [1, { kind: "main", position: 0 }],
  [2, { kind: "main", position: 1 }],
  [3, { kind: "add_on", position: 2 }],
  [4, { kind: "drink", position: 3 }],
]);

const names: Record<number, string> = { 1: "Test Rice", 2: "Test Noodles", 3: "Test Egg", 4: "Test Tea", 9: "Old Dish" };

function order(
  batch: string,
  status: KitchenOrderRow["payment_status"],
  items: [number, number][],
): KitchenOrderRow {
  return {
    delivery_batch_id: batch,
    delivery_batch_label: batch,
    payment_status: status,
    order_items: items.map(([id, quantity]) => ({ menu_item_id: id, item_name: names[id], quantity })),
  };
}

const quantities = (section: ReturnType<typeof buildKitchenTotals>["wholeDay"]) =>
  section.groups.flatMap((group) => group.items.map((item) => [item.name, item.verified, item.waiting]));

describe("buildKitchenTotals", () => {
  test("adds up the same item across verified orders in a batch", () => {
    const totals = buildKitchenTotals(
      [order("lunch-1", "verified", [[1, 2]]), order("lunch-1", "verified", [[1, 3], [4, 1]])],
      batches,
      menuInfo,
    );
    expect(quantities(totals.batches[0])).toEqual([
      ["Test Rice", 5, 0],
      ["Test Tea", 1, 0],
    ]);
    expect(totals.batches[0].verifiedOrders).toBe(2);
  });

  test("counts Needs review separately and ignores Awaiting receipt and Rejected", () => {
    const totals = buildKitchenTotals(
      [
        order("lunch-1", "verified", [[1, 1]]),
        order("lunch-1", "pending_review", [[1, 2], [2, 1]]),
        order("lunch-1", "awaiting_receipt", [[1, 10]]),
        order("lunch-1", "rejected", [[1, 10]]),
      ],
      batches,
      menuInfo,
    );
    expect(quantities(totals.batches[0])).toEqual([
      ["Test Rice", 1, 2],
      ["Test Noodles", 0, 1],
    ]);
    expect(totals.batches[0].verifiedOrders).toBe(1);
    expect(totals.batches[0].waitingOrders).toBe(1);
  });

  test("keeps batches separate, in batch order, and totals the whole day", () => {
    const totals = buildKitchenTotals(
      [order("dinner-1", "verified", [[1, 1]]), order("lunch-1", "verified", [[1, 2]])],
      batches,
      menuInfo,
    );
    expect(totals.batches.map((batch) => batch.label)).toEqual(["Lunch 1", "Lunch 2", "Dinner 1", "Dinner 2"]);
    expect(quantities(totals.batches[0])).toEqual([["Test Rice", 2, 0]]);
    expect(quantities(totals.batches[2])).toEqual([["Test Rice", 1, 0]]);
    expect(quantities(totals.wholeDay)).toEqual([["Test Rice", 3, 0]]);
  });

  test("empty batches have no groups", () => {
    const totals = buildKitchenTotals([], batches, menuInfo);
    expect(totals.batches).toHaveLength(4);
    expect(totals.batches.every((batch) => batch.groups.length === 0 && batch.verifiedOrders === 0)).toBe(true);
    expect(totals.wholeDay.groups).toEqual([]);
  });

  test("groups items as Mains, Add-ons and Drinks in menu order", () => {
    const totals = buildKitchenTotals(
      [order("lunch-1", "verified", [[4, 1], [3, 2], [2, 1], [1, 1]])],
      batches,
      menuInfo,
    );
    expect(totals.wholeDay.groups.map((group) => [group.label, group.items.map((item) => item.name)])).toEqual([
      ["Mains", ["Test Rice", "Test Noodles"]],
      ["Add-ons", ["Test Egg"]],
      ["Drinks", ["Test Tea"]],
    ]);
  });

  test("still lists an item that is no longer on the menu, as a main at the end", () => {
    const totals = buildKitchenTotals([order("lunch-1", "verified", [[9, 1], [2, 1]])], batches, menuInfo);
    expect(totals.wholeDay.groups[0].items.map((item) => item.name)).toEqual(["Test Noodles", "Old Dish"]);
  });

  test("shows an order whose batch is no longer configured under its saved label", () => {
    const totals = buildKitchenTotals([order("supper", "verified", [[1, 1]])], batches, menuInfo);
    expect(totals.batches.at(-1)).toMatchObject({ id: "supper", label: "supper", verifiedOrders: 1 });
  });
});
