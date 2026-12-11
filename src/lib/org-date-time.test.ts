import { describe, expect, it } from "vitest";
import { DEFAULT_ORG_TIME_ZONE, formatOrgDate, formatOrgDateTime } from "./org-date-time";

describe("date-times on the workspace's wall clock", () => {
  it("labels Copenhagen standard and summer time", () => {
    expect(formatOrgDateTime("2026-12-08T17:41:00.000Z", DEFAULT_ORG_TIME_ZONE)).toBe("Dec 8, 2026, 18:41 CET");
    expect(formatOrgDateTime("2026-08-01T05:41:45.000Z", DEFAULT_ORG_TIME_ZONE)).toBe("Aug 1, 2026, 07:41 CEST");
  });

  it("switches abbreviation at the spring and autumn transitions", () => {
    expect(formatOrgDateTime("2026-03-29T00:59:00Z", DEFAULT_ORG_TIME_ZONE)).toBe("Mar 29, 2026, 01:59 CET");
    expect(formatOrgDateTime("2026-03-29T01:00:00Z", DEFAULT_ORG_TIME_ZONE)).toBe("Mar 29, 2026, 03:00 CEST");
    expect(formatOrgDateTime("2026-10-25T00:30:00Z", DEFAULT_ORG_TIME_ZONE)).toBe("Oct 25, 2026, 02:30 CEST");
    expect(formatOrgDateTime("2026-10-25T01:30:00Z", DEFAULT_ORG_TIME_ZONE)).toBe("Oct 25, 2026, 02:30 CET");
  });

  it("reads the zone's calendar day when it differs from the UTC day", () => {
    expect(formatOrgDateTime("2026-12-31T23:30:00Z", DEFAULT_ORG_TIME_ZONE)).toBe("Jan 1, 2027, 00:30 CET");
    expect(formatOrgDateTime(new Date("2026-08-10T23:05:00Z"), DEFAULT_ORG_TIME_ZONE, { withYear: false })).toBe("Aug 11, 01:05 CEST");
    expect(formatOrgDateTime("2026-08-10T23:05:00Z", DEFAULT_ORG_TIME_ZONE, { withDate: false })).toBe("01:05 CEST");
    expect(formatOrgDate("2026-12-31T23:30:00Z", DEFAULT_ORG_TIME_ZONE)).toBe("Jan 1, 2027");
    expect(formatOrgDate("2026-12-08T03:41:00Z", "Pacific/Pago_Pago")).toBe("Dec 7, 2026");
  });

  it("gives other workspaces their own zone with a GMT offset", () => {
    expect(formatOrgDateTime("2026-12-08T17:41:00Z", "America/New_York")).toBe("Dec 8, 2026, 12:41 GMT-5");
    expect(formatOrgDateTime("2026-12-08T17:41:00Z", "Asia/Kolkata")).toBe("Dec 8, 2026, 23:11 GMT+5:30");
    expect(formatOrgDateTime("2026-12-08T03:41:00Z", "Pacific/Pago_Pago")).toBe("Dec 7, 2026, 16:41 GMT-11");
    expect(formatOrgDateTime("2026-12-08T17:41:00Z", "Europe/London")).toBe("Dec 8, 2026, 17:41 GMT");
    expect(formatOrgDateTime("2026-12-08T17:41:00Z", "UTC")).toBe("Dec 8, 2026, 17:41 UTC");
  });

  it("reads an unrecognized workspace zone in the default zone", () => {
    expect(formatOrgDateTime("2026-12-08T17:41:00Z", "Copenhagen")).toBe("Dec 8, 2026, 18:41 CET");
  });

  it("returns null for missing or unparseable values so callers choose the placeholder", () => {
    expect(formatOrgDateTime(null, DEFAULT_ORG_TIME_ZONE)).toBeNull();
    expect(formatOrgDateTime("not a date", DEFAULT_ORG_TIME_ZONE)).toBeNull();
    expect(formatOrgDate(undefined, DEFAULT_ORG_TIME_ZONE)).toBeNull();
  });
});
