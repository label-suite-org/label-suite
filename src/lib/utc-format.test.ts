import { describe, expect, it } from "vitest";
import { formatUtcDate, formatUtcDateTime } from "./utc-format";

describe("UTC formatting shared by server render and hydration", () => {
  it("reads the same UTC wall clock whatever the runtime locale or time zone", () => {
    expect(formatUtcDateTime("2026-08-01T05:41:45.000Z")).toBe("Aug 1, 2026, 05:41 UTC");
    expect(formatUtcDateTime(new Date("2026-08-10T23:05:00Z"), { withYear: false })).toBe("Aug 10, 23:05 UTC");
  });

  it("keeps a date-only reporting day on that calendar day", () => {
    expect(formatUtcDate("2026-07-28")).toBe("Jul 28, 2026");
    expect(formatUtcDate(new Date("2026-12-31T00:00:00Z"))).toBe("Dec 31, 2026");
  });

  it("returns null for missing or unparseable values so callers choose the placeholder", () => {
    expect(formatUtcDateTime(null)).toBeNull();
    expect(formatUtcDateTime("not a date")).toBeNull();
    expect(formatUtcDate("")).toBeNull();
  });
});
