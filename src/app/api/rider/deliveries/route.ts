import { isOrderReference } from "@/lib/order-reference";
import { isDeliveryUpdate, isFulfillmentStatus } from "@/lib/order-tracking";
import { getRider } from "@/lib/supabase/rider-access";
import { createClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

function failure(status: number, error: string) {
  return Response.json({ error }, { status, headers });
}

export async function POST(request: Request) {
  try {
    const client = await createClient();
    const rider = await getRider(client);
    if (!rider) return failure(401, "Sign in as a rider to continue.");

    if (request.headers.get("sec-fetch-site") === "cross-site" ||
        request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return failure(400, "Invalid delivery request.");
    }
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body) || !("reference" in body) ||
        !isOrderReference(body.reference)) {
      return failure(400, "Enter the full order reference.");
    }

    const nextStatus = "nextStatus" in body ? body.nextStatus : undefined;
    const confirmed = "confirmed" in body && body.confirmed === true;
    if ((nextStatus !== undefined && !isDeliveryUpdate(nextStatus)) ||
        (nextStatus === "delivered" && !confirmed)) {
      return failure(400, "Choose a valid delivery action and confirm completion.");
    }

    const { data, error } = await client.rpc("rider_delivery", {
      p_reference: body.reference,
      p_next_status: nextStatus ?? null,
      p_confirmed: confirmed,
    });
    if (error?.code === "42501") return failure(401, "Sign in as a rider to continue.");
    if (error) return failure(503, "Delivery service unavailable. Try again.");

    switch (data?.result) {
      case "missing":
        return failure(404, "No matching delivery found.");
      case "limited":
        return Response.json(
          { error: "Too many requests. Wait a minute and try again." },
          { status: 429, headers: { ...headers, "Retry-After": "60" } },
        );
      case "conflict":
        return failure(409, "Delivery status changed. Search again for the latest status.");
      case "invalid":
        return failure(400, "Invalid delivery request.");
      case "found":
        if (data.reference === body.reference && typeof data.address === "string" &&
            typeof data.batch === "string" && isFulfillmentStatus(data.fulfillmentStatus) &&
            (!nextStatus || data.fulfillmentStatus === nextStatus)) {
          return Response.json({
            reference: data.reference,
            address: data.address,
            batch: data.batch,
            fulfillmentStatus: data.fulfillmentStatus,
          }, { headers });
        }
    }
  } catch {
    // A failed session or database request must not expose provider details.
  }
  return failure(503, "Delivery service unavailable. Try again.");
}
