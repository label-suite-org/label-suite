import { SHORT_MONTHS, toValidDate } from "./utc-format";

/**
 * Date-times read on the workspace's wall clock (`orgs.timezone`). The server render and the browser's
 * hydration must produce the same string, and runtimes disagree on `toLocaleString()` output and zone
 * names, so only the numeric parts come from Intl and the string is assembled here.
 * Date-only values (due dates, reporting days) stay in UTC through `formatUtcDate`.
 */

/** `orgs.timezone` default; also the zone for islands that render without the workspace's settings. */
export const DEFAULT_ORG_TIME_ZONE = "Europe/Copenhagen";

/** Named abbreviations by UTC offset in minutes; other zones read as "GMT+H" or "GMT+H:MM". */
const ZONE_ABBREVIATIONS: Record<string, Record<number, string>> = {
  "Europe/Copenhagen": { 60: "CET", 120: "CEST" },
  UTC: { 0: "UTC" },
};

const formatters = new Map<string, Intl.DateTimeFormat>();

/** `orgs.timezone` is free text, so a name Intl rejects reads in the default zone instead of failing the render. */
function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
    } catch (error) {
      if (!(error instanceof RangeError) || timeZone === DEFAULT_ORG_TIME_ZONE) throw error;
      formatter = zoneFormatter(DEFAULT_ORG_TIME_ZONE);
    }
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

const pad = (value: number) => String(value).padStart(2, "0");

function zoneLabel(timeZone: string, offsetMinutes: number): string {
  const named = ZONE_ABBREVIATIONS[timeZone]?.[offsetMinutes];
  if (named) return named;
  if (offsetMinutes === 0) return "GMT";
  const magnitude = Math.abs(offsetMinutes);
  const minutes = magnitude % 60;
  return `GMT${offsetMinutes < 0 ? "-" : "+"}${Math.floor(magnitude / 60)}${minutes ? `:${pad(minutes)}` : ""}`;
}

/** The instant on the zone's 24-hour wall clock, with the zone's label at that instant. */
function wallClock(value: Date | string | null | undefined, timeZone: string) {
  const date = toValidDate(value);
  if (!date) return null;
  const formatter = zoneFormatter(timeZone);
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
  for (const { type, value: part } of formatter.formatToParts(date)) if (type !== "literal") parts[type] = Number(part);
  const { year = 0, month = 1, day = 0, hour = 0, minute = 0 } = parts;
  const offsetMinutes = Math.round((Date.UTC(year, month - 1, day, hour, minute) - Math.floor(date.getTime() / 60_000) * 60_000) / 60_000);
  return { year, month, day, hour, minute, zone: zoneLabel(formatter.resolvedOptions().timeZone, offsetMinutes) };
}

/** "Dec 8, 2026": the calendar day an instant falls on in the given zone, or null for a missing or invalid value. */
export function formatOrgDate(value: Date | string | null | undefined, timeZone: string): string | null {
  const clock = wallClock(value, timeZone);
  return clock && `${SHORT_MONTHS[clock.month - 1]} ${clock.day}, ${clock.year}`;
}

/**
 * "Dec 8, 2026, 18:41 CET" on the given zone's 24-hour clock, or null for a missing or invalid value.
 * `withYear: false` gives "Dec 8, 18:41 CET"; `withDate: false` gives "18:41 CET".
 */
export function formatOrgDateTime(
  value: Date | string | null | undefined,
  timeZone: string,
  { withYear = true, withDate = true }: { withYear?: boolean; withDate?: boolean } = {},
): string | null {
  const clock = wallClock(value, timeZone);
  if (!clock) return null;
  const time = `${pad(clock.hour)}:${pad(clock.minute)} ${clock.zone}`;
  if (!withDate) return time;
  return `${SHORT_MONTHS[clock.month - 1]} ${clock.day}${withYear ? `, ${clock.year}` : ""}, ${time}`;
}
