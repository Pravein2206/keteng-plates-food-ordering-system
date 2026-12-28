import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { loadSavedOrder, saveOrder, type SavedOrder } from "@/lib/pending-order";
import { ReceiptUploadError } from "@/lib/supabase/receipt-store";
import { RECEIPT_MAX_BYTES } from "@/lib/payment-receipt";
import { PaymentStep } from "./PaymentStep";
import { SavedOrderPayment } from "./SavedOrderPayment";

const saveOrderSummaryImage = vi.fn().mockResolvedValue("saved");
vi.mock("@/lib/order-summary-image", () => ({ saveOrderSummaryImage: (...args: unknown[]) => saveOrderSummaryImage(...args) }));
const uploadPaymentReceipt = vi.fn();
const getCustomerOrderTracking = vi.fn();
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/supabase/customer-order-tracking-store", () => ({
  getCustomerOrderTracking: (...args: unknown[]) => getCustomerOrderTracking(...args),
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
  getCustomerOrderTracking.mockReset().mockResolvedValue({
    paymentStatus: "awaiting_receipt",
    fulfillmentStatus: "not_started",
    rejectionReason: null,
    rejectionNote: null,
    canUploadReceipt: true,
  });
});

describe("PaymentStep", () => {
  test("shows the saved sequential reference and refreshes tracking with the original token", async () => {
    saveOrder(localStorage, { ...order, reference: "0001" });
    render(<SavedOrderPayment />);
    expect(await screen.findByText("0001")).toBeDefined();
    await screen.findByRole("heading", { name: "Waiting for Receipt" });
    expect(getCustomerOrderTracking).toHaveBeenCalledWith(expect.anything(), "0001", order.customerAccessToken);
  });

  test("shows the reference and, after status is confirmed, the amount, official QR and payment instructions", async () => {
    render(<PaymentStep order={order} savedOnPhone />);
    expect(screen.getByText("KP-TEST-2345-ABCD")).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy" })).toBeDefined();
    await screen.findByRole("heading", { name: "Waiting for Receipt" });
    expect(screen.getByText("Amount to pay").nextElementSibling?.textContent).toBe("RM17.00");
    expect(
      screen.getByRole("img", { name: "Official DuitNow QR code for Bonda Keteng Enterprise" }).getAttribute("src"),
    ).toBe("/duitnow-qr.jpeg");
    expect(screen.getByText(/Scan this QR using your banking or e-wallet app/)).toBeDefined();
    expect(screen.getByText(/upload your receipt below/)).toBeDefined();
    expect(screen.queryByText(/could not save this order/)).toBeNull();
  });

  test("shows the QR payment and receipt controls before the tracking timeline", async () => {
    render(<PaymentStep order={order} savedOnPhone />);
    const payment = await screen.findByRole("region", { name: "1. Pay" });
    const upload = screen.getByRole("form", { name: "2. Upload your receipt" });
    const timeline = screen.getByRole("region", { name: "Order progress" });
    expect(payment.compareDocumentPosition(upload) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(upload.compareDocumentPosition(timeline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open full-size QR" }).getAttribute("href")).toBe("/duitnow-qr.jpeg");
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

  test("uploads, then shows Payment Under Review and the PDF download", async () => {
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
    expect(screen.getByRole("heading", { name: "Payment Under Review" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeDefined();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save order details as image" })); });
    expect(saveOrderSummaryImage).toHaveBeenCalledWith(expect.objectContaining({
      reference: order.reference, paymentStatus: "pending_review", paymentReference: "BANK1234",
    }));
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
    expect(screen.getByRole("heading", { name: "Payment Under Review" })).toBeDefined();
  });

  test("refreshes a rejected status and allows a corrected receipt upload", async () => {
    getCustomerOrderTracking.mockResolvedValueOnce({
      paymentStatus: "rejected",
      fulfillmentStatus: "not_started",
      rejectionReason: "wrong_amount",
      rejectionNote: null,
      canUploadReceipt: true,
    });
    uploadPaymentReceipt.mockResolvedValue("attached");
    const savedOrder = { ...order, paymentStatus: "pending_review", paymentReference: "BANK1234" } as const;
    saveOrder(localStorage, savedOrder);
    render(<PaymentStep order={savedOrder} savedOnPhone />);

    expect(await screen.findByText(/Reason: Wrong amount/)).toBeDefined();
    expect(getCustomerOrderTracking).toHaveBeenCalledWith(
      expect.anything(),
      "KP-TEST-2345-ABCD",
      order.customerAccessToken,
    );
    fillForm(receipt(), "BANK5678");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload corrected receipt" }));
    });

    expect(screen.getByRole("heading", { name: "Payment Under Review" })).toBeDefined();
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
    getCustomerOrderTracking.mockResolvedValueOnce({
      paymentStatus: "verified",
      fulfillmentStatus: "not_started",
      rejectionReason: null,
      rejectionNote: null,
      canUploadReceipt: false,
    });
    render(<PaymentStep order={order} savedOnPhone />);

    expect(await screen.findByRole("heading", { name: "Payment Confirmed" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Order progress" })).toBeDefined();
    expect(screen.getByText("Payment Confirmed", { selector: "li span" })).toBeDefined();
    expect(screen.queryByLabelText(/Receipt \(photo/)).toBeNull();
    expect(screen.getByText(/A staff member has checked and verified/)).toBeDefined();
  });

  test.each(["KP-TEST-2345-ABCD", "0001"])("refreshes %s from payment through delivery", async (reference) => {
    const verified = {
      paymentStatus: "verified",
      rejectionReason: null,
      rejectionNote: null,
      canUploadReceipt: false,
    };
    getCustomerOrderTracking
      .mockResolvedValueOnce({ ...verified, fulfillmentStatus: "not_started" })
      .mockResolvedValueOnce({ ...verified, fulfillmentStatus: "delivering" })
      .mockResolvedValueOnce({ ...verified, fulfillmentStatus: "delivered" });
    render(<PaymentStep order={{ ...order, reference }} savedOnPhone />);

    expect((await screen.findByRole("listitem", { current: "step" })).textContent).toContain("Payment Confirmed");
    for (const stage of ["Delivering", "Delivered"]) {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Refresh order status" }));
      });
      expect(screen.getByRole("listitem", { current: "step" }).textContent).toContain(stage);
    }
    expect(screen.getByText("Completed")).toBeDefined();
    expect(screen.getByText(/Thanks for ordering/)).toBeDefined();
    expect(getCustomerOrderTracking).toHaveBeenCalledTimes(3);
    for (const call of getCustomerOrderTracking.mock.calls) {
      expect(call.slice(1)).toEqual([reference, order.customerAccessToken]);
    }
  });

  test("keeps corrected receipt upload available when only payment status can be confirmed", async () => {
    getCustomerOrderTracking.mockResolvedValueOnce({
      paymentStatus: "rejected",
      fulfillmentStatus: null,
      rejectionReason: "wrong_amount",
      rejectionNote: null,
      canUploadReceipt: true,
    });
    render(<PaymentStep order={order} savedOnPhone />);

    expect(await screen.findByRole("button", { name: "Upload corrected receipt" })).toBeDefined();
    expect(screen.getByText("Payment status confirmed. Delivery tracking is unavailable.")).toBeDefined();
    expect(screen.queryByRole("list", { name: "Order progress stages" })).toBeNull();
  });

  test("does not prompt another payment or upload after an unpaid order is rejected", async () => {
    getCustomerOrderTracking.mockResolvedValueOnce({
      paymentStatus: "rejected",
      fulfillmentStatus: "not_started",
      rejectionReason: null,
      rejectionNote: null,
      canUploadReceipt: false,
    });
    render(<PaymentStep order={order} savedOnPhone />);

    expect(await screen.findByRole("heading", { name: "Payment Rejected" })).toBeDefined();
    expect(screen.queryByRole("img", { name: /DuitNow QR/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Upload/ })).toBeNull();
  });

  test("keeps a legacy order but does not permit reference-only receipt uploads", async () => {
    render(<PaymentStep order={{ ...order, customerAccessToken: null }} savedOnPhone />);

    expect((await screen.findByRole("alert")).textContent).toMatch(/predates secure customer access/);
    expect(screen.queryByLabelText(/Receipt \(photo/)).toBeNull();
    expect(getCustomerOrderTracking).not.toHaveBeenCalled();
    expect(uploadPaymentReceipt).not.toHaveBeenCalled();
  });

  test("keeps saved details separate during loading and errors, then shows the confirmed stage after retry", async () => {
    getCustomerOrderTracking
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({
        paymentStatus: "verified",
        fulfillmentStatus: "preparing",
        rejectionReason: null,
        rejectionNote: null,
        canUploadReceipt: false,
      });
    render(<PaymentStep order={{ ...order, paymentStatus: "verified" }} savedOnPhone />);

    expect(screen.getByText(/Checking the latest order status/)).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Payment Confirmed" })).toBeNull();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Could not refresh order progress/);
    expect(screen.getByRole("heading", { name: "Order details saved on this phone" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Payment Confirmed" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Order progress stages" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh order status" }));
    });
    expect((await screen.findByRole("listitem", { current: "step" })).textContent).toContain("Payment Confirmed");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("clears previously confirmed progress when a later refresh cannot authenticate the order", async () => {
    getCustomerOrderTracking
      .mockResolvedValueOnce({
        paymentStatus: "verified",
        fulfillmentStatus: "out_for_delivery",
        rejectionReason: null,
        rejectionNote: null,
        canUploadReceipt: false,
      })
      .mockResolvedValueOnce(null);
    render(<PaymentStep order={order} savedOnPhone />);

    expect((await screen.findByRole("listitem", { current: "step" })).textContent).toContain("Delivering");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh order status" }));
    });
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not confirm access to this order/);
    expect(screen.queryByRole("heading", { name: "Payment Confirmed" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Order progress stages" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Upload receipt" })).toBeNull();
  });

  test("checks the latest status when a receipt was already received elsewhere", async () => {
    getCustomerOrderTracking.mockResolvedValueOnce({
      paymentStatus: "awaiting_receipt",
      fulfillmentStatus: "not_started",
      rejectionReason: null,
      rejectionNote: null,
      canUploadReceipt: true,
    }).mockResolvedValueOnce({
      paymentStatus: "verified",
      fulfillmentStatus: "ready_for_delivery",
      rejectionReason: null,
      rejectionNote: null,
      canUploadReceipt: false,
    });
    uploadPaymentReceipt.mockResolvedValue("status_changed");
    saveOrder(localStorage, order);
    render(<PaymentStep order={order} savedOnPhone />);

    await screen.findByRole("button", { name: "Upload receipt" });
    fillForm(receipt(), "BANK1234");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Upload receipt" }));
    });

    expect((await screen.findByRole("listitem", { current: "step" })).textContent).toContain("Payment Confirmed");
    expect(loadSavedOrder(localStorage)).toMatchObject({ paymentStatus: "verified", paymentReference: null });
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
    expect(screen.getByRole("heading", { name: "No recent order on this phone" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to menu" }).getAttribute("href")).toBe("/");
  });
});
