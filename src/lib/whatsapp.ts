// Builds a WhatsApp "click to chat" link (wa.me) with a message already typed.
// WhatsApp opens on the staff member's device; they check the text and press send.
// Privacy: the message only holds the order reference, amount and reason.
// No name or address, because the text travels inside the link.
import { formatRinggit } from "./money";

// Our phone numbers are stored as +60XXXXXXXXX. wa.me wants digits only.
export function toWhatsAppNumber(phoneNumber: string): string | null {
  const digits = phoneNumber.replace(/\D/g, "");
  return /^60\d{8,10}$/.test(digits) ? digits : null;
}

export function buildPaymentRejectedMessage(order: {
  reference: string;
  totalSen: number;
  reason: string;
}): string {
  return (
    `Hi, this is Keteng Plates about order ${order.reference} (${formatRinggit(order.totalSen)}). ` +
    `We could not verify your payment: ${order.reason}. ` +
    "Please reply here with the correct receipt."
  );
}

// For an order rejected before any receipt arrived (not paid in time, etc.).
export function buildOrderCancelledMessage(order: {
  reference: string;
  totalSen: number;
  reason: string;
}): string {
  return (
    `Hi, this is Keteng Plates about order ${order.reference} (${formatRinggit(order.totalSen)}). ` +
    `Your order has been cancelled: ${order.reason}. ` +
    "If you think this is a mistake, please reply here."
  );
}

export function buildWhatsAppLink(phoneNumber: string, message: string): string | null {
  const number = toWhatsAppNumber(phoneNumber);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
