// The one order summary used for both the customer and the staff PDF.
// Every amount comes from the saved order, so later menu price changes do not affect it.
import { isPaymentStatus, type PaymentStatus } from "./payment-receipt";
import { isOrderReference } from "./order-reference";

export type OrderSummary = {
  reference: string;
  createdAt: string;
  customerName: string;
  phoneNumber: string;
  address: string;
  batchLabel: string;
  paymentStatus: PaymentStatus;
  // Only filled for verified payments. Null when the order has none saved.
  paymentReference: string | null;
  verifiedAt: string | null;
  items: { name: string; quantity: number; unitPriceSen: number; lineTotalSen: number }[];
  deliveryFeeSen: number;
  totalSen: number;
};

// The customer's receipt, for the "Payment proof" page of the staff PDF.
export type PaymentProof =
  | { kind: "image"; format: "jpg" | "png"; data: Buffer }
  // The customer uploaded a PDF receipt. Its pages are added after the proof page.
  | { kind: "pdf"; data: Buffer }
  // The file is there, but it is locked, damaged or not a receipt type we accept.
  | { kind: "unreadable" }
  // The file is no longer stored (receipt images may be deleted later to save space).
  | { kind: "missing" };

// Looks at the first bytes of the file, because a file name or type can be wrong.
export function toPaymentProof(data: Buffer): PaymentProof {
  if (data.subarray(0, 3).toString("hex") === "ffd8ff") return { kind: "image", format: "jpg", data };
  if (data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return { kind: "image", format: "png", data };
  if (data.subarray(0, 5).toString("latin1") === "%PDF-") return { kind: "pdf", data };
  return { kind: "unreadable" };
}

const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

// Turns a saved order row into the summary. Picks fields one by one, so nothing
// else on the row (receipt path, review notes) can end up in the PDF.
// Returns null when the data is incomplete, rather than printing a wrong summary.
export function toOrderSummary(value: unknown): OrderSummary | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (
    !isOrderReference(row.reference) ||
    !isText(row.created_at) ||
    Number.isNaN(Date.parse(row.created_at)) ||
    !isText(row.customer_full_name) ||
    !isText(row.phone_number) ||
    !isText(row.delivery_address) ||
    !isText(row.delivery_batch_label) ||
    !isPaymentStatus(row.payment_status) ||
    !isAmount(row.total_sen) ||
    !Array.isArray(row.order_items) ||
    row.order_items.length === 0
  ) {
    return null;
  }

  const items: OrderSummary["items"] = [];
  for (const item of row.order_items as Record<string, unknown>[]) {
    if (
      !isText(item?.item_code) ||
      !isText(item.item_name) ||
      !isAmount(item.quantity) ||
      !isAmount(item.unit_price_sen) ||
      !isAmount(item.line_total_sen)
    ) {
      return null;
    }
    items.push({
      // The code tells apart items that share a name, such as a set and its add-on.
      name: `${item.item_code} ${item.item_name}`,
      quantity: item.quantity,
      unitPriceSen: item.unit_price_sen,
      lineTotalSen: item.line_total_sen,
    });
  }

  // The fee this order was charged: whatever the total has on top of the food.
  const deliveryFeeSen = row.total_sen - items.reduce((sum, item) => sum + item.lineTotalSen, 0);
  if (deliveryFeeSen < 0) return null;

  const isVerified = row.payment_status === "verified";

  return {
    reference: row.reference,
    createdAt: row.created_at,
    customerName: row.customer_full_name,
    phoneNumber: row.phone_number,
    address: row.delivery_address,
    batchLabel: row.delivery_batch_label,
    paymentStatus: row.payment_status,
    paymentReference: isVerified && isText(row.payment_reference) ? row.payment_reference : null,
    verifiedAt:
      isVerified && isText(row.reviewed_at) && !Number.isNaN(Date.parse(row.reviewed_at)) ? row.reviewed_at : null,
    items,
    deliveryFeeSen,
    totalSen: row.total_sen,
  };
}

// "keteng-plates-KP-ABCD.pdf". Keeps only characters that are safe in a file name.
export function orderSummaryFileName(reference: string): string {
  return `keteng-plates-${reference.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;
}
