export const CUSTOMER_ACCESS_TOKEN_BYTES = 32;

const CUSTOMER_ACCESS_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isCustomerAccessToken(value: unknown): value is string {
  return typeof value === "string" && CUSTOMER_ACCESS_TOKEN_PATTERN.test(value);
}

export function createCustomerAccessToken(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(CUSTOMER_ACCESS_TOKEN_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
