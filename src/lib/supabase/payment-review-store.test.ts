import { describe, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createReceiptLink,
  PaymentReviewConflictError,
  PaymentReviewError,
  RECEIPT_LINK_SECONDS,
  reviewPayment,
} from "@/lib/supabase/payment-review-store";

function rpcClient(result: { data?: unknown; error?: { message: string } | null }) {
  const rpc = vi.fn().mockResolvedValue({ data: result.data ?? null, error: result.error ?? null });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("reviewPayment", () => {
  test("sends reject with its reason and note", async () => {
    const { client, rpc } = rpcClient({ data: "rejected" });
    await expect(
      reviewPayment(client, 7, { action: "reject", reason: "other", note: "Paid to wrong account" }),
    ).resolves.toBe("rejected");
    expect(rpc).toHaveBeenCalledWith("review_payment", {
      p_order_id: 7,
      p_action: "reject",
      p_reason: "other",
      p_note: "Paid to wrong account",
    });
  });

  test("sends no reason or note for verify", async () => {
    const { client, rpc } = rpcClient({ data: "verified" });
    await reviewPayment(client, 7, { action: "verify" });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_reason: null, p_note: null });
  });

  test("records that the customer was messaged", async () => {
    const { client, rpc } = rpcClient({ data: "2026-12-05T06:51:00Z" });
    await expect(reviewPayment(client, 7, { action: "mark_messaged" })).resolves.toBe("rejected");
    expect(rpc).toHaveBeenCalledWith("mark_customer_messaged", { p_order_id: 7 });
  });

  test("reports a conflict when marking messaged on an order that is no longer rejected", async () => {
    const { client } = rpcClient({ error: { message: "Payment status changed" } });
    await expect(reviewPayment(client, 7, { action: "mark_messaged" })).rejects.toBeInstanceOf(
      PaymentReviewConflictError,
    );
  });

  test("reports a conflict when the status changed in the meantime", async () => {
    const { client } = rpcClient({ error: { message: "Payment status changed" } });
    await expect(reviewPayment(client, 7, { action: "verify" })).rejects.toBeInstanceOf(PaymentReviewConflictError);
  });

  test("reports a conflict when payment undo is blocked after preparation starts", async () => {
    const { client } = rpcClient({
      error: { message: "Payment status cannot be undone after preparation starts" },
    });
    await expect(reviewPayment(client, 7, { action: "undo" })).rejects.toBeInstanceOf(
      PaymentReviewConflictError,
    );
  });

  test("reports other database errors, including a non-staff caller", async () => {
    const { client } = rpcClient({ error: { message: "Not allowed" } });
    await expect(reviewPayment(client, 7, { action: "undo" })).rejects.toBeInstanceOf(PaymentReviewError);
  });
});

describe("createReceiptLink", () => {
  function receiptClient(receiptPath: string | null) {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { receipt_path: receiptPath }, error: null });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: "https://signed.example/r" }, error: null });
    const client = {
      from: vi.fn().mockReturnValue({ select }),
      storage: { from: vi.fn().mockReturnValue({ createSignedUrl }) },
    } as unknown as SupabaseClient;
    return { client, createSignedUrl };
  }

  test("creates a 5-minute private link to the order's receipt", async () => {
    const { client, createSignedUrl } = receiptClient("KP-TEST-2345-ABCD/a.png");
    await expect(createReceiptLink(client, 7)).resolves.toBe("https://signed.example/r");
    expect(createSignedUrl).toHaveBeenCalledWith("KP-TEST-2345-ABCD/a.png", RECEIPT_LINK_SECONDS);
    expect(RECEIPT_LINK_SECONDS).toBe(300);
  });

  test("returns null when the order has no receipt", async () => {
    const { client, createSignedUrl } = receiptClient(null);
    await expect(createReceiptLink(client, 7)).resolves.toBeNull();
    expect(createSignedUrl).not.toHaveBeenCalled();
  });
});
