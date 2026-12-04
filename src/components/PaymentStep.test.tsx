import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { loadSavedOrder, saveOrder, type SavedOrder } from "@/lib/pending-order";
import { ReceiptUploadError } from "@/lib/supabase/receipt-store";
import { RECEIPT_MAX_BYTES } from "@/lib/payment-receipt";
import { PaymentStep } from "./PaymentStep";
import { SavedOrderPayment } from "./SavedOrderPayment";

const uploadPaymentReceipt = vi.fn();
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/supabase/receipt-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/receipt-store")>()),
  uploadPaymentReceipt: (...args: unknown[]) => uploadPaymentReceipt(...args),
}));

const order: SavedOrder = {
  reference: "KP-TEST-2345-ABCD",
  totalSen: 1700,
  batchLabel: "Lunch 1",
  items: [{ name: "Test Rice", quantity: 1, lineTotalSen: 1500 }],
  placedAt: Date.now(),
  paymentStatus: "awaiting_receipt",
  paymentReference: null,
};

const receipt = () => new File(["png"], "receipt.png", { type: "image/png" });

function fillForm(file: File | null, paymentReference: string) {
  if (file) fireEvent.change(screen.getByLabelText(/Receipt \(photo/), { target: { files: [file] } });
  fireEvent.change(screen.getByLabelText("Payment reference ID"), { target: { value: paymentReference } });
}

beforeEach(() => {
  uploadPaymentReceipt.mockReset();
});

describe("PaymentStep", () => {
  test("shows the reference with a copy button and the amount to pay", () => {
    render(<PaymentStep order={order} savedOnPhone />);
    expect(screen.getByText("KP-TEST-2345-ABCD")).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy" })).toBeDefined();
    expect(screen.getByText("Amount to pay").nextElementSibling?.textContent).toBe("RM17.00");
    expect(screen.queryByText(/could not save this order/)).toBeNull();
  });

  test("copies the reference", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<PaymentStep order={order} savedOnPhone />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    });
    expect(writeText).toHaveBeenCalledWith("KP-TEST-2345-ABCD");
    expect(screen.getByRole("button", { name: "Copied" })).toBeDefined();
  });

  test("warns when the order could not be saved on the phone", () => {
    render(<PaymentStep order={order} savedOnPhone={false} />);
    expect(screen.getByRole("alert").textContent).toMatch(/copy your reference/);
  });

  test("requires a receipt and a payment reference before uploading", async () => {
    render(<PaymentStep order={order} savedOnPhone />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });
    expect(screen.getByText("Choose a photo, screenshot or PDF of your receipt.")).toBeDefined();
    expect(screen.getByText(/Enter the reference ID/)).toBeDefined();
    expect(uploadPaymentReceipt).not.toHaveBeenCalled();
  });

  test("explains what to do when a file is over 5 MB", async () => {
    render(<PaymentStep order={order} savedOnPhone />);
    const bigPdf = new File([new Uint8Array(RECEIPT_MAX_BYTES + 1)], "big.pdf", { type: "application/pdf" });
    fillForm(bigPdf, "BANK1234");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });
    expect(screen.getByText(/too large \(max 5 MB\).*screenshot/)).toBeDefined();
    expect(uploadPaymentReceipt).not.toHaveBeenCalled();
  });

  test("uploads, then shows Receipt received and Save order details", async () => {
    saveOrder(localStorage, order);
    uploadPaymentReceipt.mockResolvedValue("attached");
    render(<PaymentStep order={order} savedOnPhone />);
    fillForm(receipt(), "  BANK1234 ");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });

    const [, input] = uploadPaymentReceipt.mock.calls[0];
    expect(input).toMatchObject({
      orderReference: "KP-TEST-2345-ABCD",
      paymentReference: "BANK1234",
      receipt: { contentType: "image/png", extension: "png" },
    });
    expect(screen.getByRole("heading", { name: "Receipt received" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Save order details" })).toBeDefined();
    expect(loadSavedOrder(localStorage)).toMatchObject({
      paymentStatus: "pending_review",
      paymentReference: "BANK1234",
    });
  });

  test("shows an error with retry, and the retry reuses the already uploaded file", async () => {
    uploadPaymentReceipt
      .mockRejectedValueOnce(new ReceiptUploadError("We could not upload your receipt.", "KP-TEST-2345-ABCD/a.png"))
      .mockResolvedValueOnce("attached");
    render(<PaymentStep order={order} savedOnPhone />);
    fillForm(receipt(), "BANK1234");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("We could not upload your receipt.");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(uploadPaymentReceipt.mock.calls[1][1].receipt).toEqual({ existingPath: "KP-TEST-2345-ABCD/a.png" });
    expect(screen.getByRole("heading", { name: "Receipt received" })).toBeDefined();
  });
});

describe("/payment page (SavedOrderPayment)", () => {
  test("brings the customer back to the upload step from the order saved on this phone", () => {
    saveOrder(localStorage, order);
    render(<SavedOrderPayment />);
    expect(screen.getByText("KP-TEST-2345-ABCD")).toBeDefined();
    expect(screen.getByRole("button", { name: "Upload receipt" })).toBeDefined();
  });

  test("shows an empty state when nothing is saved", () => {
    render(<SavedOrderPayment />);
    expect(screen.getByText("No order waiting for payment")).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to menu" }).getAttribute("href")).toBe("/");
  });
});
