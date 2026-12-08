/**
 * Timestamps rendered on the server and hydrated in the browser must read the same in both.
 * `toLocaleString()` depends on the runtime's locale, time zone and ICU build (WebKit and Node
 * disagree even for en-US), so these spell out English month names in UTC by hand.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Aug 1, 2026", or null for a missing or invalid value. */
export function formatUtcDate(value: Date | string | null | undefined): string | null {
  const date = toValidDate(value);
  return date ? `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}` : null;
}

/** "Aug 1, 2026, 05:41 UTC" (or "Aug 1, 05:41 UTC" without the year), or null for a missing or invalid value. */
export function formatUtcDateTime(
  value: Date | string | null | undefined,
  { withYear = true }: { withYear?: boolean } = {},
): string | null {
  const date = toValidDate(value);
  if (!date) return null;
  const day = withYear ? formatUtcDate(date) : `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  const time = [date.getUTCHours(), date.getUTCMinutes()].map((part) => String(part).padStart(2, "0")).join(":");
  return `${day}, ${time} UTC`;
}
