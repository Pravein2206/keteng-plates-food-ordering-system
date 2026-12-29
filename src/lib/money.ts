// Money is stored and calculated as whole sen (RM1 = 100 sen).
// Only convert to "RM" text at the moment it is shown on screen.

export function formatRinggit(sen: number): string {
  if (!Number.isInteger(sen) || sen < 0) {
    throw new RangeError(`Price must be a whole, non-negative number of sen. Got: ${sen}`);
  }
  const ringgit = Math.floor(sen / 100);
  const cents = sen % 100;
  return `RM${ringgit}.${cents.toString().padStart(2, "0")}`;
}

// For sales totals, which can be large: "RM13,788.00".
export function formatRinggitWithCommas(sen: number): string {
  return formatRinggit(sen).replace(/(?<=\d)(?=(\d{3})+\.)/g, ",");
}

// The database stores prices in a whole-number column that cannot hold more than this.
export const MAX_PRICE_SEN = 2_147_483_647;

// Turns a price typed by staff ("8", "8.5", "14.90") into sen, or null if it is not a valid price.
// Works on the text itself, so there is no decimal rounding.
export function parseRinggit(input: string): number | null {
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const sen = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return sen > 0 && sen <= MAX_PRICE_SEN ? sen : null;
}
