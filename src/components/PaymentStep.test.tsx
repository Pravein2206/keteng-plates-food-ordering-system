import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { loadSavedOrder, saveOrder, type SavedOrder } from "@/lib/pending-order";
import { ReceiptUploadError } from "@/lib/supabase/receipt-store";
import { RECEIPT_MAX_BYTES } from "@/lib/payment-receipt";
import { PaymentStep } from "./PaymentStep";
import { SavedOrderPayment } from "./SavedOrderPayment";

const uploadPaymentReceipt = vi.fn();
const getCustomerPaymentStatus = vi.fn();
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/supabase/customer-payment-store", () => ({
  getCustomerPaymentStatus: (...args: unknown[]) => getCustomerPaymentStatus(...args),
}));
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
  customerAccessToken: "c".repeat(64),
  rejectionReason: null,
  rejectionNote: null,
};

const receipt = () => new File(["png"], "receipt.png", { type: "image/png" });

function fillForm(file: File | null, paymentReference: string) {
  if (file) fireEvent.change(screen.getByLabelText(/Receipt \(photo/), { target: { files: [file] } });
  fireEvent.change(screen.getByLabelText("Payment reference ID"), { target: { value: paymentReference } });
}

beforeEach(() => {
  localStorage.clear();
  uploadPaymentReceipt.mockReset();
  getCustomerPaymentStatus.mockReset().mockResolvedValue({
    paymentStatus: "awaiting_receipt",
    rejectionReason: null,
    rejectionNote: null,
    canUploadReceipt: true,
  });
});

describe("PaymentStep", () => {
  test("shows the reference, amount, official QR and manual payment instructions", () => {
    render(<PaymentStep order={order} savedOnPhone />);
    expect(screen.getByText("KP-TEST-2345-ABCD")).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy" })).toBeDefined();
    expect(screen.getByText("Amount to pay").nextElementSibling?.textContent).toBe("RM17.00");
    expect(
      screen.getByRole("img", { name: "Official DuitNow QR code for Bonda Keteng Enterprise" }).getAttribute("src"),
    ).toBe("/duitnow-qr.jpeg");
    expect(screen.getByText(/Scan this QR using your banking or e-wallet app/)).toBeDefined();
    expect(screen.getByText(/upload your receipt below/)).toBeDefined();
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
    await screen.findByRole("button", { name: "Upload receipt" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });
    expect(screen.getByText("Choose a photo, screenshot or PDF of your receipt.")).toBeDefined();
    expect(screen.getByText(/Enter the reference ID/)).toBeDefined();
    expect(uploadPaymentReceipt).not.toHaveBeenCalled();
  });

  test("displays clear guidance when the receipt-attempt limit is reached", async () => {
    uploadPaymentReceipt.mockRejectedValueOnce(
      new ReceiptUploadError(
        "For security, up to 5 receipt upload attempts are allowed per order every 24 hours. Please contact the shop if you need help.",
      ),
    );
    render(<PaymentStep order={order} savedOnPhone />);
    await screen.findByRole("button", { name: "Upload receipt" });
    fillForm(receipt(), "BANK1234");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });
    expect(screen.getByRole("alert").textContent).toMatch(/5 receipt upload attempts.*24 hours.*contact the shop/i);
  });

  test("explains what to do when a file is over 5 MB", async () => {
    render(<PaymentStep order={order} savedOnPhone />);
    await screen.findByRole("button", { name: "Upload receipt" });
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
    await screen.findByRole("button", { name: "Upload receipt" });
    fillForm(receipt(), "  BANK1234 ");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });

    const [, input] = uploadPaymentReceipt.mock.calls[0];
    expect(input).toMatchObject({
      orderReference: "KP-TEST-2345-ABCD",
      paymentReference: "BANK1234",
      customerAccessToken: order.customerAccessToken,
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
      .mockRejectedValueOnce(
        new ReceiptUploadError(
          "We could not upload your receipt.",
          "KP-TEST-2345-ABCD/9a7c7f5e-7369-4c3b-8d3c-6cb2f786d2ef/a.png",
          "9a7c7f5e-7369-4c3b-8d3c-6cb2f786d2ef",
        ),
      )
      .mockResolvedValueOnce("attached");
    render(<PaymentStep order={order} savedOnPhone />);
    await screen.findByRole("button", { name: "Upload receipt" });
    fillForm(receipt(), "BANK1234");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("We could not upload your receipt.");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(uploadPaymentReceipt.mock.calls[1][1].receipt).toEqual({
      existingPath: "KP-TEST-2345-ABCD/9a7c7f5e-7369-4c3b-8d3c-6cb2f786d2ef/a.png",
      uploadGrantId: "9a7c7f5e-7369-4c3b-8d3c-6cb2f786d2ef",
    });
    expect(screen.getByRole("heading", { name: "Receipt received" })).toBeDefined();
  });

  test("refreshes a rejected status and allows a corrected receipt upload", async () => {
    getCustomerPaymentStatus.mockResolvedValueOnce({
      paymentStatus: "rejected",
      rejectionReason: "wrong_amount",
      rejectionNote: null,
      canUploadReceipt: true,
    });
    uploadPaymentReceipt.mockResolvedValue("attached");
    render(
      <PaymentStep
        order={{ ...order, paymentStatus: "pending_review", paymentReference: "BANK1234" }}
        savedOnPhone
      />,
    );

    expect(await screen.findByText(/Reason: Wrong amount/)).toBeDefined();
    expect(getCustomerPaymentStatus).toHaveBeenCalledWith(
      expect.anything(),
      "KP-TEST-2345-ABCD",
      order.customerAccessToken,
    );
    fillForm(receipt(), "BANK5678");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload corrected receipt" }));
    });

    expect(screen.getByRole("heading", { name: "Receipt received" })).toBeDefined();
    expect(uploadPaymentReceipt).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        paymentReference: "BANK5678",
        customerAccessToken: order.customerAccessToken,
      }),
    );
    expect(loadSavedOrder(localStorage)).toMatchObject({
      paymentStatus: "pending_review",
      paymentReference: "BANK5678",
      rejectionReason: null,
    });
  });

  test("shows verified status from the database and does not offer another upload", async () => {
    getCustomerPaymentStatus.mockResolvedValueOnce({
      paymentStatus: "verified",
      rejectionReason: null,
      rejectionNote: null,
      canUploadReceipt: false,
    });
    render(<PaymentStep order={order} savedOnPhone />);

    expect(await screen.findByRole("heading", { name: "Payment verified" })).toBeDefined();
    expect(screen.queryByLabelText(/Receipt \(photo/)).toBeNull();
    expect(screen.getByText(/A staff member has checked and verified/)).toBeDefined();
  });

  test("keeps a legacy order but does not permit reference-only receipt uploads", async () => {
    render(<PaymentStep order={{ ...order, customerAccessToken: null }} savedOnPhone />);

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /before secure customer access was added.*reference alone cannot authorize receipt uploads/,
    );
    expect(screen.queryByLabelText(/Receipt \(photo/)).toBeNull();
    expect(getCustomerPaymentStatus).not.toHaveBeenCalled();
    expect(uploadPaymentReceipt).not.toHaveBeenCalled();
  });
});

describe("/payment page (SavedOrderPayment)", () => {
  test("brings the customer back to the upload step from the order saved on this phone", async () => {
    saveOrder(localStorage, order);
    render(<SavedOrderPayment />);
    expect(screen.getByText("KP-TEST-2345-ABCD")).toBeDefined();
    expect(await screen.findByRole("button", { name: "Upload receipt" })).toBeDefined();
  });

  test("shows an empty state when nothing is saved", () => {
    render(<SavedOrderPayment />);
    expect(screen.getByText("No order waiting for payment")).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to menu" }).getAttribute("href")).toBe("/");
  });
});
