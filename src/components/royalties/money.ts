/**
 * Statement reporting rows (`royalties_revenue`) store no currency. The STEM
 * import that writes them records USD, so Royalties reads them as USD.
 */
export const REPORTING_ROW_CURRENCY = "USD";

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * The one money style in Royalties: ISO currency code, grouped digits, rounded
 * to the currency's minor units. Ledger decimal strings are rounded exactly,
 * without a JavaScript number round trip.
 */
export function formatMoney(amount: number | string, currency: string): string {
  const code = currency.trim().toUpperCase();
  let formatter = formatters.get(code);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: code, currencyDisplay: "code" });
    formatters.set(code, formatter);
  }
  return formatter.format(amount as number | Intl.StringNumericLiteral);
}

export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}
