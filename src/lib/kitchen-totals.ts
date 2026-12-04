// US06: how many of each item the kitchen must prepare, per delivery batch.
//
// Only orders whose payment staff have VERIFIED are counted in the main numbers.
// Orders still waiting for a payment check (Needs review) are counted separately,
// so the kitchen can plan ahead. Awaiting receipt and Rejected orders are ignored.
import type { PaymentStatus } from "./payment-receipt";
import type { CategoryKind } from "@/types/menu";

export type KitchenOrderRow = {
  delivery_batch_id: string;
  delivery_batch_label: string;
  payment_status: PaymentStatus;
  order_items: { menu_item_id: number; item_name: string; quantity: number }[];
};

// Where an item sits on the menu, so the kitchen list follows the menu order.
export type KitchenMenuInfo = Map<number, { kind: CategoryKind; position: number }>;

export type KitchenItem = { menuItemId: number; name: string; verified: number; waiting: number };
export type KitchenGroup = { kind: CategoryKind; label: string; items: KitchenItem[] };
export type KitchenSection = {
  id: string;
  label: string;
  verifiedOrders: number;
  waitingOrders: number;
  groups: KitchenGroup[];
};
export type KitchenTotals = { wholeDay: KitchenSection; batches: KitchenSection[] };

const GROUPS: { kind: CategoryKind; label: string }[] = [
  { kind: "main", label: "Mains" },
  { kind: "add_on", label: "Add-ons" },
  { kind: "drink", label: "Drinks" },
];

type Tally = {
  verifiedOrders: number;
  waitingOrders: number;
  items: Map<number, KitchenItem>;
};

const newTally = (): Tally => ({ verifiedOrders: 0, waitingOrders: 0, items: new Map() });

function addOrder(tally: Tally, order: KitchenOrderRow, isVerified: boolean) {
  if (isVerified) tally.verifiedOrders += 1;
  else tally.waitingOrders += 1;

  for (const line of order.order_items) {
    const item =
      tally.items.get(line.menu_item_id) ??
      { menuItemId: line.menu_item_id, name: line.item_name, verified: 0, waiting: 0 };
    if (isVerified) item.verified += line.quantity;
    else item.waiting += line.quantity;
    tally.items.set(line.menu_item_id, item);
  }
}

function toSection(id: string, label: string, tally: Tally, menuInfo: KitchenMenuInfo): KitchenSection {
  // Items no longer on the menu are treated as mains and listed after the others.
  const infoOf = (item: KitchenItem) =>
    menuInfo.get(item.menuItemId) ?? { kind: "main" as const, position: Number.MAX_SAFE_INTEGER };
  const items = [...tally.items.values()].sort(
    (a, b) => infoOf(a).position - infoOf(b).position || a.name.localeCompare(b.name),
  );

  return {
    id,
    label,
    verifiedOrders: tally.verifiedOrders,
    waitingOrders: tally.waitingOrders,
    groups: GROUPS.map((group) => ({
      ...group,
      items: items.filter((item) => infoOf(item).kind === group.kind),
    })).filter((group) => group.items.length > 0),
  };
}

export function buildKitchenTotals(
  orders: KitchenOrderRow[],
  batches: readonly { id: string; label: string }[],
  menuInfo: KitchenMenuInfo,
): KitchenTotals {
  const wholeDay = newTally();
  const byBatch = new Map<string, { label: string; tally: Tally }>(
    batches.map((batch) => [batch.id, { label: batch.label, tally: newTally() }]),
  );

  for (const order of orders) {
    const isVerified = order.payment_status === "verified";
    if (!isVerified && order.payment_status !== "pending_review") continue;

    addOrder(wholeDay, order, isVerified);
    // A batch that is no longer configured still shows up, under the label saved on the order.
    let batch = byBatch.get(order.delivery_batch_id);
    if (!batch) {
      batch = { label: order.delivery_batch_label, tally: newTally() };
      byBatch.set(order.delivery_batch_id, batch);
    }
    addOrder(batch.tally, order, isVerified);
  }

  return {
    wholeDay: toSection("whole-day", "Whole day", wholeDay, menuInfo),
    batches: [...byBatch.entries()].map(([id, batch]) => toSection(id, batch.label, batch.tally, menuInfo)),
  };
}
