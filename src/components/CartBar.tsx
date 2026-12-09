"use client";

import Link from "next/link";
import type { MenuItem } from "@/types/menu";
import { buildCartLines } from "@/lib/cart";
import { calculateCartTotal } from "@/lib/cart-total";
import { formatRinggit } from "@/lib/money";
import { useCart } from "./CartProvider";

// Sticky bar at the bottom of the menu: "3 items · RM31.00 · View cart".
// Hidden while the cart is empty.
export function CartBar({ menuItems }: { menuItems: MenuItem[] }) {
  const { lines } = useCart();
  const cartLines = buildCartLines(lines, menuItems);
  if (cartLines.length === 0) return null;

  const itemCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);
  const { totalSen } = calculateCartTotal(
    cartLines.map((line) => ({ priceSen: line.item.priceSen, quantity: line.quantity })),
  );

  return (
    <div className="state-enter fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur">
      <Link
        href="/cart"
        className="touch-feedback mx-auto flex min-h-12 w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 rounded-xl bg-brand-green px-4 py-2 text-sm font-semibold text-white shadow-panel hover:bg-brand-green-dark sm:px-5 sm:text-base"
      >
        <span aria-live="polite">
          <span key={itemCount} className="quantity-enter inline-block">
            {itemCount} {itemCount === 1 ? "item" : "items"} · {formatRinggit(totalSen)}
          </span>
        </span>
        <span>View cart</span>
      </Link>
    </div>
  );
}
