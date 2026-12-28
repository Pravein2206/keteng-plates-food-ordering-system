// Saves staff menu edits (US09). The database functions check the staff role again
// and refuse the change if the item is no longer what staff saw on screen.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MenuEdit } from "@/lib/menu-edit";

export type MenuItemState = { priceSen: number; isAvailable: boolean };

export class MenuEditConflictError extends Error {
  constructor() {
    super("Someone else changed this item. The latest details are shown now.");
    this.name = "MenuEditConflictError";
  }
}

export class MenuItemNotFoundError extends Error {
  constructor() {
    super("This item is no longer on the menu.");
    this.name = "MenuItemNotFoundError";
  }
}

export class MenuEditNotAllowedError extends Error {
  constructor() {
    super("Please sign in as staff again.");
    this.name = "MenuEditNotAllowedError";
  }
}

export class MenuEditError extends Error {
  constructor() {
    super("Could not save the change. Please try again.");
    this.name = "MenuEditError";
  }
}

// Returns only the value that was saved.
export async function saveMenuEdit(
  client: SupabaseClient,
  itemId: number,
  edit: MenuEdit,
): Promise<Partial<MenuItemState>> {
  const { data, error } =
    edit.kind === "price"
      ? await client.rpc("set_menu_item_price", {
          p_item_id: itemId,
          p_expected_price_sen: edit.expectedPriceSen,
          p_price_sen: edit.priceSen,
        })
      : await client.rpc("set_menu_item_availability", {
          p_item_id: itemId,
          p_expected_is_available: edit.expectedIsAvailable,
          p_is_available: edit.isAvailable,
        });

  if (error) {
    if (error.message === "Menu item changed") throw new MenuEditConflictError();
    if (error.message === "Menu item not found") throw new MenuItemNotFoundError();
    if (error.code === "42501") throw new MenuEditNotAllowedError();
    throw new MenuEditError();
  }
  if (edit.kind === "price" && typeof data === "number") return { priceSen: data };
  if (edit.kind === "availability" && typeof data === "boolean") return { isAvailable: data };
  throw new MenuEditError();
}

// The item as it is now, shown to staff after a conflict. Null if it cannot be read.
export async function getMenuItemState(client: SupabaseClient, itemId: number): Promise<MenuItemState | null> {
  const { data, error } = await client
    .from("menu_items")
    .select("price_sen, is_available")
    .eq("id", itemId)
    .maybeSingle();
  if (error || !data) return null;
  return { priceSen: data.price_sen as number, isAvailable: data.is_available as boolean };
}
