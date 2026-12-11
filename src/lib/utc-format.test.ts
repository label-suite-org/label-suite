import { describe, expect, it } from "vitest";
import { formatUtcDate } from "./utc-format";

describe("UTC calendar dates shared by server render and hydration", () => {
  it("keeps a date-only reporting day on that calendar day", () => {
    expect(formatUtcDate("2026-07-28")).toBe("Jul 28, 2026");
    expect(formatUtcDate(new Date("2026-12-31T00:00:00Z"))).toBe("Dec 31, 2026");
  });

  it("returns null for missing or unparseable values so callers choose the placeholder", () => {
    expect(formatUtcDate("")).toBeNull();
    expect(formatUtcDate("not a date")).toBeNull();
  });
});
