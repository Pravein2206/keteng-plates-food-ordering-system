import { expect, test } from "vitest";
import { groupDispatchOrders, dispatchSnapshot, type DispatchOrder } from "./dispatch";

const date = "2026-12-29";
const row: DispatchOrder = {
  id: 1, reference: "0001", batchId: "lunch-1", batchLabel: "Old lunch",
  address: "  Unit 2, Block A\nLeave at desk  ", createdAt: "2026-12-28T16:00:00Z",
  paymentStatus: "verified", status: "not_started", riderId: null,
};

test("groups on batch ID and trimmed address while preserving every original value", () => {
  const second = { ...row, id: 2, reference: "KP-TEST-2345-ABCD", address: row.address.trim(), batchLabel: "New lunch" };
  const unit = { ...row, id: 3, address: "Unit 3, Block A\nLeave at desk" };
  const instructions = { ...row, id: 4, address: "Unit 2, Block A\nRing bell" };
  const otherBatch = { ...row, id: 5, batchId: "old-batch" };
  const result = groupDispatchOrders([row, second, unit, instructions, otherBatch, row], date);
  expect(result.map(b => b.count)).toEqual([4, 1]);
  expect(result[0].stops).toHaveLength(3);
  expect(result[0].stops[0]).toEqual({ address: row.address.trim(), orders: [row, second] });
  expect(result[1].stops[0].orders).toEqual([otherBatch]);
  expect(dispatchSnapshot([second, row])).toEqual([
    { id: 1, riderId: null, status: "not_started" }, { id: 2, riderId: null, status: "not_started" },
  ]);
});

test("includes only verified, undelivered orders within the Malaysia day", () => {
  const result = groupDispatchOrders([
    row,
    { ...row, id: 2, createdAt: "2026-12-29T15:59:59Z", status: "out_for_delivery" },
    { ...row, id: 3, createdAt: "2026-12-29T16:00:00Z" },
    { ...row, id: 4, createdAt: "2026-12-28T15:59:59Z" },
    { ...row, id: 5, status: "received_by_customer" },
    { ...row, id: 6, status: "delivered" },
    { ...row, id: 7, paymentStatus: "pending_review" },
    { ...row, id: 8, paymentStatus: "rejected" },
    { ...row, id: 9, paymentStatus: "awaiting_receipt" },
    { ...row, id: 10, status: "delivering" },
  ], date);
  expect(result[0].stops[0].orders.map(o => o.id)).toEqual([1, 2, 10]);
});
