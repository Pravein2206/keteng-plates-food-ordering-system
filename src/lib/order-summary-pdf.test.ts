// @vitest-environment node
import { randomBytes } from "node:crypto";
import { inflateSync } from "node:zlib";
import { degrees, PDFDocument } from "pdf-lib";
import { describe, expect, test } from "vitest";
import { orderSummaryFileName, toOrderSummary, toPaymentProof, type OrderSummary } from "./order-summary";
import { MAX_PDF_BYTES, MAX_RECEIPT_PAGES, renderOrderSummaryPdf, toPrintable } from "./order-summary-pdf";

const row = {
  reference: "KP-TEST-2345-ABCD",
  created_at: "2026-12-09T16:30:00Z",
  customer_full_name: "Test Customer",
  phone_number: "+60123456789",
  delivery_address: "12 Test Street",
  delivery_batch_label: "Lunch 1",
  payment_status: "verified",
  payment_reference: "TESTBANK1",
  reviewed_at: "2026-12-09T17:05:00Z",
  total_sen: 2500,
  order_items: [
    { item_code: "T1", item_name: "Test Rice Set", unit_price_sen: 1500, quantity: 1, line_total_sen: 1500 },
    { item_code: "T2", item_name: "Test Noodles", unit_price_sen: 400, quantity: 2, line_total_sen: 800 },
  ],
};
// A tiny synthetic picture, not a real receipt.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
// A made-up PDF receipt. Its page size (300 x 500) tells its pages apart from our A4 pages.
async function pdfReceipt(pageCount: number, change?: (receipt: PDFDocument) => void) {
  const receipt = await PDFDocument.create();
  for (let page = 1; page <= pageCount; page++) receipt.addPage([300, 500]).drawText(`Sample receipt ${page}`);
  change?.(receipt);
  return Buffer.from(await receipt.save());
}
const summary = () => toOrderSummary(row) as OrderSummary;

// Reads the text back out of the PDF: unpack each stream, then decode its text pieces.
function readPdf(pdf: Buffer) {
  const raw = pdf.toString("latin1");
  let text = "";
  for (const match of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(match[1], "latin1")).toString("latin1");
    } catch {
      continue;
    }
    for (const block of content.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      for (const piece of block[1].matchAll(/<([0-9a-f]+)>/gi)) text += Buffer.from(piece[1], "hex").toString("latin1");
      text += "\n";
    }
  }
  return { raw, text, pages: (raw.match(/\/Type \/Page\b/g) ?? []).length };
}

describe("toOrderSummary", () => {
  test("keeps the saved amounts and works out the delivery fee that was charged", () => {
    expect(summary()).toMatchObject({ reference: row.reference, deliveryFeeSen: 200, totalSen: 2500 });
  });

  test("ignores private fields and refuses incomplete orders", () => {
    const withPrivate = toOrderSummary({ ...row, receipt_path: "secret/path.png", rejection_note: "staff only" });
    expect(JSON.stringify(withPrivate)).not.toMatch(/secret|staff only/);
    expect(toOrderSummary({ ...row, order_items: [] })).toBeNull();
    expect(toOrderSummary({ ...row, total_sen: 100 })).toBeNull();
    expect(toOrderSummary(null)).toBeNull();
  });

  test("file names are safe for any reference format", () => {
    expect(orderSummaryFileName("KP-TEST-2345-ABCD")).toBe("keteng-plates-KP-TEST-2345-ABCD.pdf");
    expect(orderSummaryFileName('0000 0001"/..')).toBe("keteng-plates-0000-0001-.pdf");
  });
});

describe("renderOrderSummaryPdf", () => {
  test.each(["0001", "10000", "KP-0123456789ABCDEF0123456789ABCDEF"])(
    "preserves %s as searchable text and keeps the payment reference separate",
    async (reference) => {
      const order = toOrderSummary({ ...row, reference })!;
      const text = readPdf(await renderOrderSummaryPdf(order)).text.replaceAll("\n", "");
      expect(text).toContain(reference);
      expect(text).toContain("TESTBANK1");
      expect(orderSummaryFileName(reference)).toBe(`keteng-plates-${reference}.pdf`);
    },
  );

  test("has searchable reference, Malaysia date, details, items, fee and total", async () => {
    const pdf = await renderOrderSummaryPdf(summary());
    // One line of the PDF can be stored in several pieces, so join them before searching.
    const text = readPdf(pdf).text.replaceAll("\n", "");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    for (const expected of [
      "KP-TEST-2345-ABCD", "10 Dec 2026", "Test Customer", "+60123456789", "12 Test Street", "Lunch 1",
      "PAID", "Payment Confirmed", "TESTBANK1", "1:05 am", "Total paid", "Test Rice Set", "RM15.00", "Test Noodles", "RM8.00", "RM2.00", "RM25.00",
    ]) {
      expect(text).toContain(expected);
    }
  });

  test.each(["awaiting_receipt", "pending_review", "rejected"])("a %s order is never shown as paid", async (status) => {
    const order = toOrderSummary({ ...row, payment_status: status }) as OrderSummary;
    const text = readPdf(await renderOrderSummaryPdf(order)).text.replaceAll("\n", "");
    expect(text).toContain("RM25.00");
    expect(text).not.toMatch(/PAID|Total paid|Payment Confirmed|TESTBANK1|Verified on/);
  });

  test("a verified order gets a payment proof page with the receipt photo", async () => {
    const { raw, text, pages } = readPdf(await renderOrderSummaryPdf(summary(), toPaymentProof(png)));
    expect(pages).toBe(2);
    expect(raw).toContain("/Subtype /Image");
    expect(text.replaceAll("\n", "")).toContain("Payment proof");
  });

  test.each([
    ["a damaged PDF", Buffer.from("%PDF-1.7 test"), "locked or damaged"],
    ["a file that is not a picture", Buffer.from("not an image"), "damaged"],
    ["a photo that was cut off", png.subarray(0, 40), "damaged"],
  ])("%s gets a note instead of a picture", async (_name, file, note) => {
    const { raw, text } = readPdf(await renderOrderSummaryPdf(summary(), toPaymentProof(file)));
    expect(raw).not.toContain("/Subtype /Image");
    expect(text.replaceAll("\n", "")).toContain(note);
  });

  test("a PDF receipt is added after the proof page, the right way up", async () => {
    const receipt = await pdfReceipt(2, (file) => file.getPage(1).setRotation(degrees(90)));
    const pdf = await PDFDocument.load(await renderOrderSummaryPdf(summary(), toPaymentProof(receipt)));
    expect(pdf.getPages().map((page) => Math.round(page.getWidth()))).toEqual([595, 595, 300, 300]);
    expect(pdf.getPage(3).getRotation().angle).toBe(90);
    expect(pdf.getTitle()).toBe("Order KP-TEST-2345-ABCD");
  });

  test("a very long PDF receipt stops at the page limit", async () => {
    const receipt = await pdfReceipt(MAX_RECEIPT_PAGES + 5);
    const pdf = await PDFDocument.load(await renderOrderSummaryPdf(summary(), toPaymentProof(receipt)));
    expect(pdf.getPageCount()).toBe(2 + MAX_RECEIPT_PAGES);
  });

  test("a password-protected PDF receipt gets a note", async () => {
    const receipt = await pdfReceipt(1, (file) => {
      file.context.trailerInfo.Encrypt = file.context.register(file.context.obj({ Filter: "Standard" }));
    });
    const { text, pages } = readPdf(await renderOrderSummaryPdf(summary(), toPaymentProof(receipt)));
    expect(pages).toBe(2);
    expect(text.replaceAll("\n", "")).toContain("locked or damaged");
  });

  test("a receipt too large to send gets a note", async () => {
    const receipt = await pdfReceipt(1, (file) => {
      const filler = file.context.register(file.context.stream(randomBytes(MAX_PDF_BYTES)));
      file.getPage(0).node.set(file.context.obj({ Filler: 0 }).keys()[0], filler);
    });
    const pdf = await renderOrderSummaryPdf(summary(), toPaymentProof(receipt));
    expect(pdf.length).toBeLessThan(MAX_PDF_BYTES);
    expect(readPdf(pdf).text.replaceAll("\n", "")).toContain("too large");
  });

  test("an unpaid order never gets a payment proof page", async () => {
    const order = toOrderSummary({ ...row, payment_status: "pending_review" }) as OrderSummary;
    for (const file of [png, await pdfReceipt(1)]) {
      expect(readPdf(await renderOrderSummaryPdf(order, toPaymentProof(file))).pages).toBe(1);
    }
  });

  test("a verified order without a saved reference still shows as paid", async () => {
    const order = toOrderSummary({ ...row, payment_reference: null, reviewed_at: null }) as OrderSummary;
    const text = readPdf(await renderOrderSummaryPdf(order)).text.replaceAll("\n", "");
    expect(text).toContain("PAID");
    expect(text).not.toMatch(/Payment reference|Verified on/);
  });

  test("a long order keeps every line and the final total across pages", async () => {
    const items = Array.from({ length: 70 }, (_, index) => ({
      name: `Item ${index + 1} ${"with a very long name ".repeat(5)}end${index + 1}`,
      quantity: 1,
      unitPriceSen: 100,
      lineTotalSen: 100,
    }));
    const { text, pages } = readPdf(await renderOrderSummaryPdf({ ...summary(), items, totalSen: 7200 }));
    expect(pages).toBeGreaterThan(2);
    for (const index of [1, 35, 70]) expect(text).toContain(`end${index}`);
    expect(text.match(/end\d+/g)).toHaveLength(70);
    expect(text).toContain("RM72.00");
  });

  test("letters the font cannot draw become question marks", () => {
    expect(toPrintable("Café 陈 😀 ’quote’\nLine 2")).toBe("Café ? ? 'quote', Line 2");
  });
});
