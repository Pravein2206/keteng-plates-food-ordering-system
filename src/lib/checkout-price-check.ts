// Stops an order when menu prices changed after the customer opened checkout (US09),
// so nobody is charged a total they did not see. The database still works out the
// real total; this only compares it with what the customer had on screen.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CartLine } from "./cart";
import { calculateCartTotal } from "./cart-total";
import { allMenuItems, getMenu } from "./menu";
import { OrderPersistenceError, OrderPriceChangedError } from "./order-submission";

export async function assertExpectedTotal(
  client: SupabaseClient,
  items: CartLine[],
  expectedTotalSen: number,
): Promise<void> {
  let prices: Map<number, number>;
  try {
    prices = new Map(allMenuItems(await getMenu(client)).map((item) => [item.id, item.priceSen]));
  } catch {
    throw new OrderPersistenceError();
  }
  const lines = items.flatMap(({ itemId, quantity }) => {
    const priceSen = prices.get(itemId);
    return priceSen === undefined ? [] : [{ priceSen, quantity }];
  });
  // Items that left the menu are refused by the database with their own message.
  if (lines.length !== items.length) return;
  if (calculateCartTotal(lines).totalSen !== expectedTotalSen) throw new OrderPriceChangedError();
}
