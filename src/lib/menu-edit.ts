// Rules for staff menu edits (US09). One request changes one thing: the price or
// the availability. "expected" is the value staff saw on screen, so we can tell
// when somebody else changed the item first.
import { MAX_PRICE_SEN, parseRinggit } from "./money";

export type MenuEdit =
  | { kind: "price"; priceSen: number; expectedPriceSen: number }
  | { kind: "availability"; isAvailable: boolean; expectedIsAvailable: boolean };

export type MenuEditCheck = { ok: true; edit: MenuEdit } | { ok: false; error: string };

export const INVALID_PRICE_MESSAGE = "Enter a price above RM0, for example 8 or 14.90.";

function hasExactly(body: object, keys: string[]): boolean {
  const actual = Object.keys(body);
  return actual.length === keys.length && keys.every((key) => actual.includes(key));
}

// Checks untrusted JSON. Anything other than the two known shapes is refused.
export function checkMenuEdit(body: unknown): MenuEditCheck {
  const invalid: MenuEditCheck = { ok: false, error: "Invalid menu change." };
  if (typeof body !== "object" || body === null || Array.isArray(body)) return invalid;

  if (hasExactly(body, ["price", "expectedPriceSen"])) {
    const { price, expectedPriceSen } = body as Record<string, unknown>;
    if (
      typeof expectedPriceSen !== "number" ||
      !Number.isInteger(expectedPriceSen) ||
      expectedPriceSen <= 0 ||
      expectedPriceSen > MAX_PRICE_SEN
    ) {
      return invalid;
    }
    const priceSen = typeof price === "string" ? parseRinggit(price) : null;
    if (priceSen === null) return { ok: false, error: INVALID_PRICE_MESSAGE };
    return { ok: true, edit: { kind: "price", priceSen, expectedPriceSen } };
  }

  if (hasExactly(body, ["isAvailable", "expectedIsAvailable"])) {
    const { isAvailable, expectedIsAvailable } = body as Record<string, unknown>;
    if (typeof isAvailable !== "boolean" || typeof expectedIsAvailable !== "boolean") return invalid;
    return { ok: true, edit: { kind: "availability", isAvailable, expectedIsAvailable } };
  }

  return invalid;
}
