import { isCustomerAccessToken } from "./customer-access";
import {
  isPaymentStatus,
  REJECTION_REASONS,
  type PaymentStatus,
  type RejectionReason,
} from "./payment-receipt";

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
  paymentStatus: PaymentStatus;
  paymentReference: string | null;
  customerAccessToken: string | null;
  rejectionReason: RejectionReason | null;
  rejectionNote: string | null;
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

type StoredOrder = Omit<SavedOrder, "customerAccessToken" | "rejectionReason" | "rejectionNote"> &
  Partial<Pick<SavedOrder, "customerAccessToken" | "rejectionReason" | "rejectionNote">>;

function isStoredOrder(value: unknown): value is StoredOrder {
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
    isPaymentStatus(order.paymentStatus) &&
    (order.paymentReference === null || typeof order.paymentReference === "string") &&
    (order.customerAccessToken === undefined ||
      order.customerAccessToken === null ||
      isCustomerAccessToken(order.customerAccessToken)) &&
    (order.rejectionReason === undefined ||
      order.rejectionReason === null ||
      (typeof order.rejectionReason === "string" &&
        (REJECTION_REASONS as readonly string[]).includes(order.rejectionReason))) &&
    (order.rejectionNote === undefined ||
      order.rejectionNote === null ||
      typeof order.rejectionNote === "string")
  );
}

export function parseSavedOrder(raw: string | null, now: number = Date.now()): SavedOrder | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isStoredOrder(parsed) || now - parsed.placedAt > PENDING_ORDER_MAX_AGE_MS) return null;
    return {
      ...parsed,
      customerAccessToken: parsed.customerAccessToken ?? null,
      rejectionReason: parsed.rejectionReason ?? null,
      rejectionNote: parsed.rejectionNote ?? null,
    };
  } catch {
    return null;
  }
}

export function loadSavedOrder(storage: Storage | undefined, now: number = Date.now()): SavedOrder | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_ORDER_STORAGE_KEY);
    const order = parseSavedOrder(raw, now);
    if (raw && !order) storage.removeItem(PENDING_ORDER_STORAGE_KEY);
    return order;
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
