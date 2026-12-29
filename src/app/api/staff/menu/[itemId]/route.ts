// PATCH /api/staff/menu/:itemId
// Body: { price: "8.50", expectedPriceSen } or { isAvailable, expectedIsAvailable }
import { checkMenuEdit } from "@/lib/menu-edit";
import { isStaffUser, parseOrderId } from "@/lib/staff-orders";
import { SupabaseConfigError } from "@/lib/supabase/env";
import {
  getMenuItemState,
  MenuEditConflictError,
  MenuEditError,
  MenuEditNotAllowedError,
  MenuItemNotFoundError,
  saveMenuEdit,
} from "@/lib/supabase/menu-edit-store";
import { createClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store" };
const failure = (error: string, status: number, extra: object = {}) =>
  Response.json({ error, ...extra }, { status, headers: noStore });

export async function PATCH(request: Request, ctx: RouteContext<"/api/staff/menu/[itemId]">) {
  // Same rule as order ids: a positive whole number.
  const itemId = parseOrderId((await ctx.params).itemId);
  if (itemId === null) return failure("This item is no longer on the menu.", 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure("Invalid menu change.", 400);
  }

  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error || !isStaffUser(data.user)) return failure("Please sign in as staff again.", 401);

    const check = checkMenuEdit(body);
    if (!check.ok) return failure(check.error, 400);

    try {
      return Response.json({ item: await saveMenuEdit(client, itemId, check.edit) }, { headers: noStore });
    } catch (saveError) {
      if (saveError instanceof MenuEditConflictError) {
        return failure(saveError.message, 409, { item: await getMenuItemState(client, itemId) });
      }
      throw saveError;
    }
  } catch (error) {
    if (error instanceof MenuEditNotAllowedError) return failure(error.message, 401);
    if (error instanceof MenuItemNotFoundError) return failure(error.message, 404);
    if (error instanceof MenuEditError) return failure(error.message, 503);
    if (error instanceof SupabaseConfigError) {
      return failure("Menu editing is unavailable because the database is not configured.", 503);
    }
    throw error;
  }
}
