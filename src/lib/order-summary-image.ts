// "Save order details": draws a simple picture of the order summary that the
// customer can keep in their photo gallery. No phone number or address on it.
import { saveFile } from "./save-file";
import { formatRinggit } from "./money";
import { getPaymentTrackingLabel } from "./order-tracking";
import type { SavedOrder } from "./pending-order";

export type SummaryLine = { text: string; style: "title" | "reference" | "label" | "body" | "total" };

export function buildOrderSummaryLines(order: SavedOrder): SummaryLine[] {
  const placed = new Date(order.placedAt).toLocaleString("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    dateStyle: "medium",
    timeStyle: "short",
  });
  return [
    { text: "Keteng Plates order", style: "title" },
    { text: "Order reference", style: "label" },
    { text: order.reference, style: "reference" },
    { text: `Placed: ${placed}`, style: "body" },
    { text: `Delivery batch: ${order.batchLabel}`, style: "body" },
    ...order.items.map((item) => ({
      text: `${item.name} × ${item.quantity}   ${formatRinggit(item.lineTotalSen)}`,
      style: "body" as const,
    })),
    { text: `Total: ${formatRinggit(order.totalSen)}`, style: "total" },
    ...(order.paymentReference
      ? [{ text: `Payment reference: ${order.paymentReference}`, style: "body" as const }]
      : []),
    { text: `Payment status: ${getPaymentTrackingLabel(order.paymentStatus)}`, style: "body" },
  ];
}

const FONTS: Record<SummaryLine["style"], string> = {
  title: "bold 40px sans-serif",
  label: "24px sans-serif",
  reference: "bold 44px monospace",
  body: "26px sans-serif",
  total: "bold 32px sans-serif",
};
const LINE_HEIGHT: Record<SummaryLine["style"], number> = {
  title: 72,
  label: 40,
  reference: 72,
  body: 44,
  total: 64,
};

async function drawSummary(lines: SummaryLine[]): Promise<Blob | null> {
  const width = 900;
  const padding = 56;
  const height = padding * 2 + lines.reduce((sum, line) => sum + LINE_HEIGHT[line.style], 0);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.fillStyle = "#fbf8f2";
  context.fillRect(0, 0, width, height);
  let y = padding;
  for (const line of lines) {
    y += LINE_HEIGHT[line.style];
    context.font = FONTS[line.style];
    context.fillStyle = line.style === "label" ? "#627269" : "#143f31";
    // Long item names are cut to fit the picture width.
    let text = line.text;
    while (line.style !== "reference" && context.measureText(text).width > width - padding * 2 && text.length > 4) {
      text = `${text.slice(0, -2)}…`;
    }
    context.fillText(text, padding, y - 14, width - padding * 2);
  }
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export async function saveOrderSummaryImage(order: SavedOrder) {
  const blob = await drawSummary(buildOrderSummaryLines(order));
  if (!blob) throw new Error("Could not prepare the order image.");
  return saveFile(blob, `keteng-plates-${order.reference}.png`);
}
