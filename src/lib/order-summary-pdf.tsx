// Draws the order summary PDF (server only).
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { MALAYSIA_TIME_ZONE } from "./delivery-batches";
import { formatRinggit } from "./money";
import { orderSummaryFileName, type OrderSummary } from "./order-summary";
import { getPaymentTrackingLabel } from "./order-tracking";

const styles = StyleSheet.create({
  page: { padding: 40, paddingBottom: 56, fontSize: 11, fontFamily: "Helvetica", color: "#18352b" },
  brand: { fontSize: 12, fontFamily: "Helvetica-Bold", color: "#1d5b45" },
  title: { marginTop: 14, color: "#496257" },
  reference: { marginTop: 4, fontSize: 22, fontFamily: "Helvetica-Bold" },
  paid: {
    position: "absolute",
    top: 40,
    right: 40,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 4,
    backgroundColor: "#1d5b45",
    color: "#ffffff",
    fontSize: 14,
    fontFamily: "Helvetica-Bold",
  },
  details: { marginTop: 16, paddingVertical: 10, borderTop: "1 solid #e6dfd3", borderBottom: "1 solid #e6dfd3" },
  detail: { flexDirection: "row", paddingVertical: 3 },
  detailLabel: { width: 110, color: "#496257" },
  detailValue: { flex: 1 },
  tableHead: { flexDirection: "row", marginTop: 16, paddingBottom: 6, borderBottom: "1 solid #18352b", fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", paddingVertical: 6, borderBottom: "1 solid #eee8de" },
  name: { flex: 1, paddingRight: 10 },
  quantity: { width: 45, textAlign: "right" },
  money: { width: 95, textAlign: "right" },
  totals: { marginTop: 10, marginLeft: "auto", width: 230 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  grandTotal: { marginTop: 4, paddingTop: 7, borderTop: "1 solid #18352b", fontSize: 14, fontFamily: "Helvetica-Bold" },
  footer: { position: "absolute", bottom: 26, left: 40, right: 40, fontSize: 9, color: "#496257" },
});

// The PDF's built-in font covers Latin letters only. Show anything else (such as emoji
// or Chinese characters) as "?" instead of random symbols.
export function toPrintable(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\r\n\t]+/g, ", ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/gu, "?");
}

const malaysiaTime = (time: string) =>
  new Date(time).toLocaleString("en-MY", { timeZone: MALAYSIA_TIME_ZONE, dateStyle: "medium", timeStyle: "short" });

function OrderSummaryDocument({ order }: { order: OrderSummary }) {
  const isPaid = order.paymentStatus === "verified";
  const details = [
    ["Order date", malaysiaTime(order.createdAt)],
    ["Customer", order.customerName],
    ["Phone", order.phoneNumber],
    ["Delivery batch", order.batchLabel],
    ["Delivery address", order.address],
    ["Payment", getPaymentTrackingLabel(order.paymentStatus)],
    ...(order.verifiedAt ? [["Verified on", malaysiaTime(order.verifiedAt)]] : []),
    ...(order.paymentReference ? [["Payment reference", order.paymentReference]] : []),
  ];
  const subtotalSen = order.totalSen - order.deliveryFeeSen;

  return (
    <Document title={`Order ${order.reference}`} author="Keteng Plates" creator="Keteng Plates" producer="Keteng Plates">
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>Keteng Plates · Bonda Keteng Enterprise</Text>
        {isPaid ? <Text style={styles.paid}>PAID</Text> : null}
        <Text style={styles.title}>Order summary</Text>
        <Text style={styles.reference}>{toPrintable(order.reference)}</Text>

        <View style={styles.details}>
          {details.map(([label, value]) => (
            <View key={label} style={styles.detail}>
              <Text style={styles.detailLabel}>{label}</Text>
              <Text style={styles.detailValue}>{toPrintable(value)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.tableHead} fixed>
          <Text style={styles.name}>Item</Text>
          <Text style={styles.quantity}>Qty</Text>
          <Text style={styles.money}>Price</Text>
          <Text style={styles.money}>Amount</Text>
        </View>
        {order.items.map((item, index) => (
          <View key={index} style={styles.row} wrap={false}>
            <Text style={styles.name}>{toPrintable(item.name)}</Text>
            <Text style={styles.quantity}>{item.quantity}</Text>
            <Text style={styles.money}>{formatRinggit(item.unitPriceSen)}</Text>
            <Text style={styles.money}>{formatRinggit(item.lineTotalSen)}</Text>
          </View>
        ))}

        <View style={styles.totals} wrap={false}>
          <View style={styles.totalRow}>
            <Text>Food subtotal</Text>
            <Text>{formatRinggit(subtotalSen)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text>Delivery fee</Text>
            <Text>{formatRinggit(order.deliveryFeeSen)}</Text>
          </View>
          <View style={[styles.totalRow, styles.grandTotal]}>
            <Text>{isPaid ? "Total paid" : "Total"}</Text>
            <Text>{formatRinggit(order.totalSen)}</Text>
          </View>
        </View>

        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) =>
            `${toPrintable(order.reference)}  ·  Page ${pageNumber} of ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

export function renderOrderSummaryPdf(order: OrderSummary): Promise<Buffer> {
  return renderToBuffer(<OrderSummaryDocument order={order} />);
}

export async function orderSummaryPdfResponse(order: OrderSummary): Promise<Response> {
  return new Response(new Uint8Array(await renderOrderSummaryPdf(order)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${orderSummaryFileName(order.reference)}"`,
      "Cache-Control": "no-store",
    },
  });
}
