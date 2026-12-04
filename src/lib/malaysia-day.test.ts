import { describe, expect, test } from "vitest";
import { isDateString, malaysiaDateOf, malaysiaDayRange } from "@/lib/malaysia-day";

describe("Malaysia calendar days", () => {
  test("an order at 11:59 pm and one at 12:01 am fall on different Malaysian days", () => {
    expect(malaysiaDateOf(new Date("2026-12-05T15:59:00Z"))).toBe("2026-12-05"); // 11:59 pm MYT
    expect(malaysiaDateOf(new Date("2026-12-05T16:01:00Z"))).toBe("2026-12-06"); // 12:01 am MYT
  });

  test("a day runs from midnight to midnight Malaysia time", () => {
    expect(malaysiaDayRange("2026-12-05")).toEqual({
      start: "2026-12-04T16:00:00.000Z",
      end: "2026-12-05T16:00:00.000Z",
    });
  });

  test("accepts real dates only", () => {
    expect(isDateString("2026-12-05")).toBe(true);
    for (const value of ["2026-02-30", "2026-1-5", "05/12/2026", "", null, "2026-12-05T00:00"]) {
      expect(isDateString(value)).toBe(false);
    }
  });
});
