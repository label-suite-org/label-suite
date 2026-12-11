/**
 * Calendar dates rendered on the server and hydrated in the browser must read the same in both.
 * `toLocaleString()` depends on the runtime's locale, time zone and ICU build (WebKit and Node
 * disagree even for en-US), so these spell out English month names in UTC by hand.
 * Date-times read in the workspace's time zone through `formatOrgDateTime` (org-date-time.ts).
 */
export const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function toValidDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Aug 1, 2026", or null for a missing or invalid value. */
export function formatUtcDate(value: Date | string | null | undefined): string | null {
  const date = toValidDate(value);
  return date ? `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}` : null;
}
