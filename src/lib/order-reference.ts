// Keep references as text across checkout, storage, tracking and exports.
// Accept both historical KP formats and canonical positive bigint numbers.
export function isOrderReference(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (/^KP-[A-Z0-9-]{8,40}$/.test(value)) return true;
  if (!/^(?:[0-9]{4}|[1-9][0-9]{4,18})$/.test(value)) return false;
  return value !== "0000" && (value.length < 19 || value <= "9223372036854775807");
}
