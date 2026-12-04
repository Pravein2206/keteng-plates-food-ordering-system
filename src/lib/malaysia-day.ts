// Calendar days in Malaysia time (UTC+8, no daylight saving).
// Orders are stored with a UTC timestamp; "today" for the shop means today in Malaysia.
import { MALAYSIA_TIME_ZONE } from "./delivery-batches";

// "YYYY-MM-DD" for the given moment in Malaysia.
export function malaysiaDateOf(moment: Date): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MALAYSIA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(moment);
}

// True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-30).
export function isDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// The start (inclusive) and end (exclusive) of a Malaysian calendar day, as UTC ISO strings.
export function malaysiaDayRange(date: string): { start: string; end: string } {
  const start = new Date(`${date}T00:00:00.000+08:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start: start.toISOString(), end: end.toISOString() };
}
