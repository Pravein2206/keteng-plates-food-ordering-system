import { describe, expect, test } from "vitest";
import { checkMenuEdit, INVALID_PRICE_MESSAGE } from "./menu-edit";
import { formatRinggitWithCommas, MAX_PRICE_SEN, parseRinggit } from "./money";

describe("parseRinggit", () => {
  test.each([
    ["8", 800],
    ["8.5", 850],
    ["14.90", 1490],
    [" 0.01 ", 1],
    ["1.10", 110],
    ["21474836.47", MAX_PRICE_SEN],
  ])("%s becomes %i sen", (text, sen) => expect(parseRinggit(text)).toBe(sen));

  test.each(["", "0", "0.00", "-8", "8.505", "8,50", "RM8", "1e3", "8.", ".5", "abc", "21474836.48", "999999999"])(
    "refuses %j",
    (text) => expect(parseRinggit(text)).toBeNull(),
  );
});

test.each([
  [0, "RM0.00"],
  [33_651, "RM336.51"],
  [100_000, "RM1,000.00"],
  [1_378_800, "RM13,788.00"],
  [123_456_789, "RM1,234,567.89"],
])("%i sen is shown as %s", (sen, text) => expect(formatRinggitWithCommas(sen)).toBe(text));

describe("checkMenuEdit", () => {
  test("accepts a price change and an availability change", () => {
    expect(checkMenuEdit({ price: "8.50", expectedPriceSen: 800 })).toEqual({
      ok: true,
      edit: { kind: "price", priceSen: 850, expectedPriceSen: 800 },
    });
    expect(checkMenuEdit({ isAvailable: false, expectedIsAvailable: true })).toEqual({
      ok: true,
      edit: { kind: "availability", isAvailable: false, expectedIsAvailable: true },
    });
  });

  test("explains an invalid price", () => {
    expect(checkMenuEdit({ price: "0", expectedPriceSen: 800 })).toEqual({ ok: false, error: INVALID_PRICE_MESSAGE });
  });

  test.each([
    null,
    [],
    {},
    { price: "8" },
    { price: "8", expectedPriceSen: 800, name: "New name" },
    { price: "8", expectedPriceSen: 800, isAvailable: true, expectedIsAvailable: true },
    { price: "8", expectedPriceSen: "800" },
    { isAvailable: "false", expectedIsAvailable: true },
    { isAvailable: 0, expectedIsAvailable: true },
  ])("refuses %j", (body) => expect(checkMenuEdit(body).ok).toBe(false));
});
