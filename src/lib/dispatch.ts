import { getNextFulfillmentStatus, type FulfillmentStatus } from "./order-tracking";
import { malaysiaDayRange } from "./malaysia-day";
import type { PaymentStatus } from "./payment-receipt";

export type DispatchOrder = {
  id: number;
  reference: string;
  createdAt: string;
  batchId: string;
  batchLabel: string;
  address: string;
  paymentStatus: PaymentStatus;
  status: FulfillmentStatus;
  riderId: string | null;
};

export type DispatchRider = { id: string; label: string };
export type DispatchStop = { address: string; orders: DispatchOrder[] };
export type DispatchBatch = { id: string; stops: DispatchStop[]; count: number };

export function groupDispatchOrders(orders: DispatchOrder[], date: string): DispatchBatch[] {
  const { start, end } = malaysiaDayRange(date);
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  const batches = new Map<string, DispatchBatch>();
  const stops = new Map<string, Map<string, DispatchStop>>();
  const seen = new Set<number>();

  for (const order of orders) {
    const placed = Date.parse(order.createdAt);
    if (order.paymentStatus !== "verified" || !getNextFulfillmentStatus(order.status) ||
        !(placed >= startMs && placed < endMs) || seen.has(order.id)) continue;
    seen.add(order.id);
    let batch = batches.get(order.batchId);
    if (!batch) {
      batch = { id: order.batchId, stops: [], count: 0 };
      batches.set(order.batchId, batch);
      stops.set(order.batchId, new Map());
    }
    const locations = stops.get(order.batchId)!;
    const address = order.address.trim();
    let stop = locations.get(address);
    if (!stop) {
      stop = { address, orders: [] };
      locations.set(address, stop);
      batch.stops.push(stop);
    }
    stop.orders.push(order);
    batch.count++;
  }
  return [...batches.values()];
}

export function dispatchSnapshot(orders: DispatchOrder[]) {
  return orders.map(({ id, riderId, status }) => ({ id, riderId, status })).sort((a, b) => a.id - b.id);
}
