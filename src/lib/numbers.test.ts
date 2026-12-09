import { describe, expect, it } from "vitest";
import { formatNumber } from "./numbers";

describe("formatNumber", () => {
  it("groups digits the en-US way whatever the runtime locale", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
    expect(formatNumber(-98765)).toBe("-98,765");
    expect(formatNumber(1234.5)).toBe("1,234.5");
  });
});
