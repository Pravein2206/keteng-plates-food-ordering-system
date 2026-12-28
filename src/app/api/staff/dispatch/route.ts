import { isDateString } from "@/lib/malaysia-day";
import { isFulfillmentStatus } from "@/lib/order-tracking";
import { isStaffUser } from "@/lib/staff-orders";
import { createClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function isSnapshotRow(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "number" && Number.isSafeInteger(row.id) && row.id > 0 &&
    isFulfillmentStatus(row.status) &&
    (row.riderId === null || (typeof row.riderId === "string" && uuid.test(row.riderId)));
}

export async function POST(request: Request) {
  try {
    const client = await createClient();
    const { data, error } = await client.auth.getUser();
    if (error || !isStaffUser(data.user)) return fail(401, "Please sign in as staff again.");

    if (request.headers.get("sec-fetch-site") === "cross-site" ||
        request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return fail(400, "Invalid assignment request.");
    }
    const body = await request.json().catch(() => null);
    if (!body || !isDateString(body.date) || typeof body.batchId !== "string" || !body.batchId ||
        typeof body.address !== "string" || !body.address.trim() ||
        typeof body.riderId !== "string" || !uuid.test(body.riderId) ||
        !Array.isArray(body.expected) || !body.expected.length || !body.expected.every(isSnapshotRow) ||
        !["group", "order"].includes(body.scope) || (body.scope === "order" && body.expected.length !== 1)) {
      return fail(400, "Select a valid rider and delivery.");
    }

    const result = await client.rpc("assign_dispatch_rider", {
      p_date: body.date,
      p_batch_id: body.batchId,
      p_address: body.address.trim(),
      p_rider_id: body.riderId,
      p_expected: body.expected,
      p_order_id: body.scope === "order" ? body.expected[0].id : null,
    });
    if (result.error?.code === "42501") return fail(401, "Please sign in as staff again.");
    if (result.data === "invalid_rider") return fail(409, "This rider is no longer available. Review the updated list.");
    if (result.data === "conflict") return fail(409, "The delivery changed. Review the updated list before assigning again.");
    if (!result.error && result.data === "assigned") return Response.json({ ok: true }, { headers });
  } catch {
    // Never return database details to the browser.
  }
  return fail(503, "Could not save the assignment. Please try again.");
}
