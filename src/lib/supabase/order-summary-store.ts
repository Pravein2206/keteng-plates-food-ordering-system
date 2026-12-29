// Loads one saved order for the PDF summary.
import type { SupabaseClient } from "@supabase/supabase-js";
import { toOrderSummary, toPaymentProof, type OrderSummary, type PaymentProof } from "@/lib/order-summary";
import { RECEIPT_BUCKET } from "./receipt-store";

export class OrderSummaryLoadError extends Error {
  constructor() {
    super("Could not prepare the order PDF. Please try again.");
    this.name = "OrderSummaryLoadError";
  }
}

// Customer copy: needs the secret token saved on their phone. Null means "no match".
export async function getCustomerOrderSummary(
  client: SupabaseClient,
  reference: string,
  customerAccessToken: string,
): Promise<OrderSummary | null> {
  const { data, error } = await client.rpc("get_customer_order_summary", {
    p_order_reference: reference,
    p_customer_access_token: customerAccessToken,
  });
  if (error) throw new OrderSummaryLoadError();
  if (data === null) return null;
  const summary = toOrderSummary(data);
  if (!summary) throw new OrderSummaryLoadError();
  return summary;
}

// Staff copy: Row Level Security only returns orders to signed-in staff.
export async function getStaffOrderSummary(client: SupabaseClient, orderId: number): Promise<OrderSummary | null> {
  const { data, error } = await client
    .from("orders")
    .select(
      "reference, created_at, customer_full_name, phone_number, delivery_address, delivery_batch_label, payment_status, payment_reference, reviewed_at, total_sen, order_items (item_code, item_name, unit_price_sen, quantity, line_total_sen)",
    )
    .eq("id", orderId)
    .order("id", { referencedTable: "order_items" })
    .maybeSingle();
  if (error) throw new OrderSummaryLoadError();
  if (!data) return null;
  const summary = toOrderSummary(data);
  if (!summary) throw new OrderSummaryLoadError();
  return summary;
}

// Staff only: the storage rules let nobody else read receipts.
// A deleted file is normal and gives "missing". Any other problem is an error, so staff
// can try again instead of getting a PDF that wrongly says there is no receipt.
export async function getStaffPaymentProof(client: SupabaseClient, orderId: number): Promise<PaymentProof> {
  const { data: order, error } = await client
    .from("orders")
    .select("receipt_path")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new OrderSummaryLoadError();
  if (!order?.receipt_path) return { kind: "missing" };

  const { data: file, error: fileError } = await client.storage.from(RECEIPT_BUCKET).download(order.receipt_path);
  if (fileError) {
    const { status, statusCode } = fileError as { status?: number; statusCode?: string };
    if (status === 404 || statusCode === "404" || statusCode === "NoSuchKey") return { kind: "missing" };
    throw new OrderSummaryLoadError();
  }
  return toPaymentProof(Buffer.from(await file.arrayBuffer()));
}
