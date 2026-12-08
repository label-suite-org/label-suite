/**
 * Statement reporting rows (`royalties_revenue`) store no currency. The STEM
 * import that writes them records USD, so Royalties reads them as USD.
 */
export const REPORTING_ROW_CURRENCY = "USD";

/** Ledger amounts are stored with eight decimal places. */
const LEDGER_SCALE = 8;
const decimalPattern = /^-?\d+(\.\d+)?$/;
const formatters = new Map<string, Intl.NumberFormat | null>();

function formatter(code: string, exact: boolean): Intl.NumberFormat | null {
  const key = `${code}:${exact}`;
  if (formatters.has(key)) return formatters.get(key)!;
  let result: Intl.NumberFormat | null = null;
  try {
    const options: Intl.NumberFormatOptions = { style: "currency", currency: code, currencyDisplay: "code", signDisplay: "negative" };
    result = new Intl.NumberFormat("en-US", options);
    if (exact) {
      const minorDigits = result.resolvedOptions().minimumFractionDigits ?? 2;
      result = new Intl.NumberFormat("en-US", { ...options, minimumFractionDigits: minorDigits, maximumFractionDigits: Math.max(minorDigits, LEDGER_SCALE) });
    }
  } catch {
    // Not an ISO 4217 code; format() falls back to the raw code and amount.
  }
  formatters.set(key, result);
  return result;
}

function format(amount: number | string | null | undefined, currency: string, exact: boolean): string {
  if (amount == null) return "—";
  if (typeof amount === "string" ? !decimalPattern.test(amount.trim()) : !Number.isFinite(amount)) return "—";
  const code = currency.trim().toUpperCase();
  const value = typeof amount === "string" ? amount.trim() : amount;
  return formatter(code, exact)?.format(value as number | Intl.StringNumericLiteral) ?? `${code} ${value}`.trim();
}

/**
 * The one money style in Royalties: ISO currency code, grouped digits, rounded
 * to the currency's minor units. Ledger decimal strings are rounded exactly,
 * without a JavaScript number round trip. Missing or malformed amounts show "—".
 */
export function formatMoney(amount: number | string | null | undefined, currency: string): string {
  return format(amount, currency, false);
}

/**
 * Exact ledger amounts (up to eight decimals, trailing zeros trimmed, never
 * fewer than the currency's minor digits) for places where the user enters a
 * value the server compares exactly, such as payouts against posted balances.
 */
export function formatExactMoney(amount: number | string | null | undefined, currency: string): string {
  return format(amount, currency, true);
}

export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}
