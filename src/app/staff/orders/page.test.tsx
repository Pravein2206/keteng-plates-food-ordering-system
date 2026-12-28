import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { StaffOrder } from "@/lib/staff-orders";
import StaffOrdersPage from "./page";

const getStaffOrders = vi.fn();
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/staff-orders", async (original) => ({
  ...(await original<typeof import("@/lib/staff-orders")>()),
  getStaffOrders: (...args: unknown[]) => getStaffOrders(...args),
}));

test("staff see stored references verbatim alongside the separate payment references", async () => {
  const references = ["KP-TEST-2345-ABCD", "0001", "10000"];
  const orders: StaffOrder[] = references.map((reference, index) => ({
    id: index + 50,
    reference,
    customer_full_name: "Test Customer",
    phone_number: "+60123456789",
    delivery_address: "Test Street",
    delivery_batch_id: "lunch-1",
    delivery_batch_label: "Lunch 1",
    total_sen: 1700,
    created_at: "2026-12-28T03:00:00Z",
    payment_status: "pending_review",
    fulfillment_status: "not_started",
    payment_reference: "BANK1234",
    receipt_uploaded_at: "2026-12-28T03:10:00Z",
    reviewed_at: null,
    rejection_reason: null,
    rejection_note: null,
    customer_messaged_at: null,
    order_items: [],
  }));
  getStaffOrders.mockResolvedValue(orders);

  render(await StaffOrdersPage({ searchParams: Promise.resolve({}), params: Promise.resolve({}) }));

  for (const name of references) {
    const article = screen.getByRole("article", { name });
    expect(article.querySelector("h2")?.textContent?.trim()).toBe(name);
    expect(article.textContent).toContain("Payment reference: BANK1234");
  }
});
