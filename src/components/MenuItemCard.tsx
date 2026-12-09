import { formatRinggit } from "@/lib/money";
import type { PhotoMenuItem } from "@/lib/menu-photos";
import type { MenuItem } from "@/types/menu";
import { AddToCartControl } from "./AddToCartControl";
import { MenuItemImage } from "./MenuItemImage";

// One menu item. Available items get an "Add" button (then "− 1 +").
// Sold-out items are labelled "Sold out" and have no add button.
export function MenuItemCard({ item }: { item: MenuItem | PhotoMenuItem }) {
  const hasLivePrice = "priceSen" in item;
  return (
    <li className="menu-card grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl border border-border bg-surface p-2.5 shadow-card sm:flex sm:flex-col sm:rounded-3xl sm:p-3">
      <MenuItemImage item={item} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 px-1 py-1 sm:gap-3 sm:px-2 sm:pt-1 sm:pb-2">
        <p className="text-xs font-semibold tracking-wide text-text-muted">{item.code}</p>
        <h3 className="text-base leading-snug font-bold text-foreground sm:text-lg">{item.name}</h3>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-between">
          {hasLivePrice ? <p className="font-bold text-brand-green tabular-nums">{formatRinggit(item.priceSen)}</p> : null}
          {!hasLivePrice ? (
            <span className="inline-flex min-h-11 items-center rounded-full bg-surface-muted px-3 text-xs font-semibold text-text-muted">
              Menu preview
            </span>
          ) : item.isAvailable ? <AddToCartControl item={item} /> : (
            <span className="rounded-full bg-brand-orange-soft px-3 py-1.5 text-xs font-semibold text-brand-rust">
              Sold out
            </span>
          )}
        </div>
      </div>
    </li>
  );
}
