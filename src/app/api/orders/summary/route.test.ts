// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../../staff/orders/[orderId]/summary/route";
import { POST } from "./route";

const rpc = vi.fn();
const getUser = vi.fn();
const maybeSingle = vi.fn();
const receiptRow = vi.fn();
const downloadReceipt = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc,
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ order: () => ({ maybeSingle }), maybeSingle: receiptRow }) }) }),
    storage: { from: () => ({ download: downloadReceipt }) },
  }),
}));

const token = "c".repeat(64);
const order = {
  reference: "KP-TEST-2345-ABCD",
  created_at: "2026-12-10T04:00:00Z",
  customer_full_name: "Test Customer",
  phone_number: "+60123456789",
  delivery_address: "12 Test Street",
  delivery_batch_label: "Lunch 1",
  payment_status: "verified",
  payment_reference: "TESTBANK1",
  reviewed_at: "2026-12-10T05:00:00Z",
  total_sen: 1700,
  order_items: [{ item_code: "T1", item_name: "Test Rice", unit_price_sen: 1500, quantity: 1, line_total_sen: 1500 }],
};
// A tiny synthetic picture, not a real receipt.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const body = async (response: Response) => Buffer.from(await response.arrayBuffer()).toString("latin1");
const customer = (body: unknown) =>
  POST(new Request("http://localhost/api/orders/summary", { method: "POST", body: JSON.stringify(body) }));
const staff = (orderId = "7") =>
  GET(new Request("http://localhost/x"), { params: Promise.resolve({ orderId }) });

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: order, error: null });
  maybeSingle.mockReset().mockResolvedValue({ data: order, error: null });
  receiptRow.mockReset().mockResolvedValue({ data: { receipt_path: "secret-folder/receipt.png" }, error: null });
  downloadReceipt.mockReset().mockResolvedValue({ data: new Blob([png]), error: null });
  getUser.mockReset().mockResolvedValue({ data: { user: { app_metadata: { role: "staff" } } }, error: null });
});

describe("customer PDF", () => {
  test("returns a private PDF named after the reference, without the token", async () => {
    const response = await customer({ reference: order.reference, customerAccessToken: token });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Disposition")).toContain("keteng-plates-KP-TEST-2345-ABCD.pdf");
    expect(Buffer.from(await response.arrayBuffer()).toString("latin1")).not.toContain(token);
  });

  test("a guessed reference or wrong token gets nothing", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect((await customer({ reference: "KP-GUESS", customerAccessToken: token })).status).toBe(404);
  });

  test.each(["0001", "10000"])("uses %s for both PDF copies and keeps the receipt staff-only", async (reference) => {
    const saved = { ...order, reference };
    rpc.mockResolvedValue({ data: saved, error: null });
    maybeSingle.mockResolvedValue({ data: saved, error: null });
    const customerCopy = await customer({ reference, customerAccessToken: token });
    expect(rpc).toHaveBeenCalledWith("get_customer_order_summary", {
      p_order_reference: reference, p_customer_access_token: token,
    });
    expect(customerCopy.headers.get("Content-Disposition")).toContain(`keteng-plates-${reference}.pdf`);
    expect(await body(customerCopy)).not.toContain("/Subtype /Image");
    expect(downloadReceipt).not.toHaveBeenCalled();
    const staffCopy = await staff();
    expect(staffCopy.headers.get("Content-Disposition")).toContain(`keteng-plates-${reference}.pdf`);
    expect(await body(staffCopy)).toContain("/Subtype /Image");
  });

  test("never includes the private receipt", async () => {
    const pdf = await body(await customer({ reference: order.reference, customerAccessToken: token }));
    expect(pdf).not.toContain("/Subtype /Image");
    expect(downloadReceipt).not.toHaveBeenCalled();
  });

  test("a missing token never reaches the database", async () => {
    expect((await customer({ reference: order.reference })).status).toBe(400);
    expect((await customer(null)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("a database problem can be retried", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await customer({ reference: order.reference, customerAccessToken: token })).status).toBe(503);
  });
});

describe("staff PDF", () => {
  test("staff get the PDF", async () => {
    const response = await staff();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
  });

  test("a verified order includes the receipt, but not where it is stored", async () => {
    const pdf = await body(await staff());
    expect(pdf).toContain("/Subtype /Image");
    expect(pdf).not.toContain("secret-folder");
    expect(downloadReceipt).toHaveBeenCalledExactlyOnceWith("secret-folder/receipt.png");
  });

  test("a deleted receipt still gives a PDF", async () => {
    downloadReceipt.mockResolvedValue({ data: null, error: { status: 400, statusCode: "404" } });
    const response = await staff();
    expect(response.status).toBe(200);
    expect(await body(response)).not.toContain("/Subtype /Image");
  });

  test("a storage problem asks staff to try again", async () => {
    downloadReceipt.mockResolvedValue({ data: null, error: { status: 500, statusCode: "500" } });
    expect((await staff()).status).toBe(503);
  });

  test("an order that is not verified does not load the receipt", async () => {
    maybeSingle.mockResolvedValue({ data: { ...order, payment_status: "pending_review" }, error: null });
    expect((await staff()).status).toBe(200);
    expect(downloadReceipt).not.toHaveBeenCalled();
  });

  test.each([null, { app_metadata: { role: "rider" } }])("not signed in as staff: %j", async (user) => {
    getUser.mockResolvedValue({ data: { user }, error: null });
    expect((await staff()).status).toBe(401);
    expect(maybeSingle).not.toHaveBeenCalled();
  });

  test("unknown orders are not found", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await staff()).status).toBe(404);
    expect((await staff("abc")).status).toBe(404);
  });
});
