// Remembers the customer's latest order on their phone (browser localStorage).
//
// Why: to pay, customers leave our page for their bank app. Phones often reload
// or close the tab in the background. When they come back, we use this saved copy
// to return them to the receipt upload step, and they never lose their reference.
//
// Stored: reference, total, batch, item names/quantities and payment progress.
// Not stored: name, phone number or address.

export const PENDING_ORDER_STORAGE_KEY = "keteng-plates:latest-order:v1";

// Orders are for same-day batches; after 3 days the saved copy is no longer useful.
export const PENDING_ORDER_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export type SavedOrderItem = { name: string; quantity: number; lineTotalSen: number };

export type SavedOrder = {
  reference: string;
  totalSen: number;
  batchLabel: string;
  items: SavedOrderItem[];
  placedAt: number;
  // "awaiting_receipt" until the receipt is uploaded from this phone.
  paymentStatus: "awaiting_receipt" | "pending_review";
  paymentReference: string | null;
};

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isSavedItem(value: unknown): value is SavedOrderItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.name === "string" &&
    item.name.length > 0 &&
    isPositiveInteger(item.quantity) &&
    isPositiveInteger(item.lineTotalSen)
  );
}

function isSavedOrder(value: unknown): value is SavedOrder {
  if (typeof value !== "object" || value === null) return false;
  const order = value as Record<string, unknown>;
  return (
    typeof order.reference === "string" &&
    /^KP-[A-Z0-9-]{8,40}$/.test(order.reference) &&
    isPositiveInteger(order.totalSen) &&
    typeof order.batchLabel === "string" &&
    Array.isArray(order.items) &&
    order.items.every(isSavedItem) &&
    typeof order.placedAt === "number" &&
    (order.paymentStatus === "awaiting_receipt" || order.paymentStatus === "pending_review") &&
    (order.paymentReference === null || typeof order.paymentReference === "string")
  );
}

export function loadSavedOrder(
  storage: Storage | undefined,
  now: number = Date.now(),
): SavedOrder | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isSavedOrder(parsed) || now - parsed.placedAt > PENDING_ORDER_MAX_AGE_MS) {
      storage.removeItem(PENDING_ORDER_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// Returns false when the phone would not let us save (private mode, storage full).
export function saveOrder(storage: Storage | undefined, order: SavedOrder): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify(order));
    return true;
  } catch {
    return false;
  }
}
