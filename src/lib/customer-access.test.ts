import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createCustomerAccessToken,
  isCustomerAccessToken,
} from "@/lib/customer-access";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("customer access credentials", () => {
  test("creates a random 256-bit token in hex", () => {
    vi.stubGlobal("crypto", webcrypto);
    const first = createCustomerAccessToken();
    const second = createCustomerAccessToken();

    expect(isCustomerAccessToken(first)).toBe(true);
    expect(first).not.toBe(second);
    expect(first).toHaveLength(64);
  });

  test("rejects malformed customer tokens", () => {
    expect(isCustomerAccessToken("short")).toBe(false);
    expect(isCustomerAccessToken("g".repeat(64))).toBe(false);
  });
});
