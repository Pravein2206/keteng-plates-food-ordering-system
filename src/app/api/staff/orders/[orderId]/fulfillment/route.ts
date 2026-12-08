import { isFulfillmentStatus } from "@/lib/order-tracking";
import { isStaffUser, parseOrderId } from "@/lib/staff-orders";
import { SupabaseConfigError } from "@/lib/supabase/env";
import {
  advanceOrderFulfillment,
  FulfillmentAccessError,
  FulfillmentTransitionConflictError,
  FulfillmentUpdateError,
} from "@/lib/supabase/fulfillment-store";
import { createClient } from "@/lib/supabase/server";

const noStore = { "Cache-Control": "no-store" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/staff/orders/[orderId]/fulfillment">,
) {
  const orderId = parseOrderId((await ctx.params).orderId);
  if (orderId === null) {
    return Response.json({ error: "Order not found." }, { status: 404, headers: noStore });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid progress update." }, { status: 400, headers: noStore });
  }
  const nextStatus = isRecord(body) ? body.nextStatus : null;
  if (!isFulfillmentStatus(nextStatus) || nextStatus === "not_started") {
    return Response.json({ error: "Choose a valid next progress stage." }, { status: 400, headers: noStore });
  }

  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error || !isStaffUser(data.user)) {
      return Response.json({ error: "Please sign in as staff again." }, { status: 401, headers: noStore });
    }

    const fulfillmentStatus = await advanceOrderFulfillment(client, orderId, nextStatus);
    return Response.json({ fulfillmentStatus }, { headers: noStore });
  } catch (error) {
    if (error instanceof FulfillmentTransitionConflictError) {
      return Response.json({ error: error.message }, { status: 409, headers: noStore });
    }
    if (error instanceof FulfillmentAccessError) {
      return Response.json({ error: error.message }, { status: 401, headers: noStore });
    }
    if (error instanceof FulfillmentUpdateError || error instanceof SupabaseConfigError) {
      return Response.json({ error: "Could not update order progress." }, { status: 503, headers: noStore });
    }
    throw error;
  }
}
