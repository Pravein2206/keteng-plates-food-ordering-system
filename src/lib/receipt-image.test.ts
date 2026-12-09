import { describe, expect, test } from "vitest";
import { fitWithin, isHeic, MAX_IMAGE_SIDE_PX, prepareReceipt, shouldShrink } from "@/lib/receipt-image";
import { RECEIPT_MAX_BYTES, RECEIPT_TOO_LARGE_MESSAGE } from "@/lib/payment-receipt";

describe("which receipts get shrunk", () => {
  test("big JPG/PNG photos and all HEIC photos are shrunk", () => {
    expect(shouldShrink({ type: "image/jpeg", name: "a.jpg", size: 3_000_000 })).toBe(true);
    expect(shouldShrink({ type: "image/png", name: "a.png", size: 3_000_000 })).toBe(true);
    expect(shouldShrink({ type: "image/heic", name: "a.heic", size: 500_000 })).toBe(true);
    expect(shouldShrink({ type: "", name: "IMG_0001.HEIC", size: 500_000 })).toBe(true);
  });

  test("small screenshots and PDFs are uploaded as they are", () => {
    expect(shouldShrink({ type: "image/png", name: "a.png", size: 400_000 })).toBe(false);
    expect(shouldShrink({ type: "application/pdf", name: "a.pdf", size: 4_000_000 })).toBe(false);
  });

  test("recognises HEIC by type or file name", () => {
    expect(isHeic({ type: "image/heif", name: "x" })).toBe(true);
    expect(isHeic({ type: "image/jpeg", name: "x.jpg" })).toBe(false);
  });
});

describe("fitWithin", () => {
  test("keeps the shape when shrinking a tall screenshot", () => {
    expect(fitWithin(1170, 2532)).toEqual({ width: 924, height: MAX_IMAGE_SIDE_PX });
  });

  test("never makes small images bigger", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("prepareReceipt", () => {
  // jsdom cannot draw images, so these cover files that are not shrunk.
  test("passes a small PDF through unchanged", async () => {
    const file = new File(["%PDF-1.4 test"], "receipt.pdf", { type: "application/pdf" });
    const result = await prepareReceipt(file);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.file).toBe(file);
      expect(result.check.extension).toBe("pdf");
    }
  });

  test("rejects a PDF over 5 MB with the screenshot advice", async () => {
    const file = new File([new Uint8Array(RECEIPT_MAX_BYTES + 1)], "big.pdf", { type: "application/pdf" });
    expect(await prepareReceipt(file)).toEqual({ ok: false, error: RECEIPT_TOO_LARGE_MESSAGE });
  });

  test("rejects a HEIC photo the browser cannot convert", async () => {
    const file = new File(["heic"], "IMG_0001.HEIC", { type: "image/heic" });
    const result = await prepareReceipt(file);
    expect(result.ok).toBe(false);
  });
});
