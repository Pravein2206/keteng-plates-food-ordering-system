// Prepares a receipt before upload: big or iPhone (HEIC) photos are redrawn as a
// smaller JPG in the browser, so a 12 MB camera photo becomes a few hundred KB.
// Small JPG/PNG screenshots and PDFs are uploaded as they are, so text stays sharp.
import { checkReceiptFile, RECEIPT_WRONG_TYPE_MESSAGE, type ReceiptFileCheck } from "./payment-receipt";

// Photos bigger than this are shrunk.
export const SHRINK_ABOVE_BYTES = 1024 * 1024;
// Longest side after shrinking. Tall phone screenshots stay readable at this size.
export const MAX_IMAGE_SIDE_PX = 2000;
const JPEG_QUALITY = 0.85;

const HEIC_TYPES = ["image/heic", "image/heif"];

export function isHeic(file: { type: string; name: string }): boolean {
  return HEIC_TYPES.includes(file.type) || /\.hei[cf]$/i.test(file.name);
}

export function shouldShrink(file: { type: string; name: string; size: number }): boolean {
  if (isHeic(file)) return true;
  return (file.type === "image/jpeg" || file.type === "image/png") && file.size > SHRINK_ABOVE_BYTES;
}

// New width and height that fit inside MAX_IMAGE_SIDE_PX, keeping the shape.
export function fitWithin(width: number, height: number, maxSide = MAX_IMAGE_SIDE_PX) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function redrawAsJpeg(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    // White background, so transparent PNG areas do not turn black in the JPG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  } catch {
    // The browser cannot read this image (e.g. HEIC outside Safari).
    return null;
  }
}

export type PreparedReceipt =
  | { ok: true; file: Blob; check: Extract<ReceiptFileCheck, { ok: true }> }
  | { ok: false; error: string };

export async function prepareReceipt(file: File): Promise<PreparedReceipt> {
  let result: Blob = file;
  if (shouldShrink(file)) {
    const shrunk = await redrawAsJpeg(file);
    if (shrunk) {
      result = shrunk;
    } else if (isHeic(file)) {
      return { ok: false, error: RECEIPT_WRONG_TYPE_MESSAGE };
    }
    // A JPG/PNG we could not shrink is still checked as it is (it may be under 5 MB).
  }
  const check = checkReceiptFile(result);
  return check.ok ? { ok: true, file: result, check } : check;
}
