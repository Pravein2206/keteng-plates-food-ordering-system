import { describe, expect, test } from "vitest";
import { staffOrdersHref } from "./staff-orders-href";

describe("staffOrdersHref", () => {
  test("leaves today out of the link and keeps the status", () => {
    expect(staffOrdersHref("2026-12-05", "2026-12-05")).toBe("/staff/orders");
    expect(staffOrdersHref("2026-12-05", "2026-12-05", "verified")).toBe("/staff/orders?status=verified");
    expect(staffOrdersHref("2026-12-04", "2026-12-05", "verified")).toBe(
      "/staff/orders?date=2026-12-04&status=verified",
    );
  });
});
