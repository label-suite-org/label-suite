import { describe, expect, it } from "vitest";
import { formatExactMoney, formatMoney } from "./money";

describe("royalty money formatting", () => {
  it("rounds ledger decimal strings to the currency's minor units without a number round trip", () => {
    expect(formatMoney("9007199254740993.12345678", "eur")).toBe("EUR\u00a09,007,199,254,740,993.12");
    expect(formatMoney("1000.5", "JPY")).toBe("JPY\u00a01,001");
  });

  it("does not show a negative sign on amounts that round to zero", () => {
    expect(formatMoney(-0.004, "USD")).toBe("USD\u00a00.00");
    expect(formatMoney("-5", "USD")).toBe("-USD\u00a05.00");
  });

  it("shows missing or malformed amounts as unavailable instead of zero or NaN", () => {
    for (const amount of [null, undefined, "", "abc", "1,000", "1e3", Number.NaN]) {
      expect(formatMoney(amount, "USD")).toBe("—");
    }
  });

  it("falls back to the raw code when the currency is not an ISO code", () => {
    expect(formatMoney("5", "US$")).toBe("US$ 5");
    expect(formatMoney("5", "EURO")).toBe("EURO 5");
    expect(formatMoney("5", "")).toBe("5");
  });

  it("keeps the exact ledger precision a payout is compared against", () => {
    expect(formatExactMoney("1.00500000", "USD")).toBe("USD\u00a01.005");
    expect(formatExactMoney("1.00000000", "USD")).toBe("USD\u00a01.00");
    expect(formatExactMoney("12.34567891", "EUR")).toBe("EUR\u00a012.34567891");
    expect(formatExactMoney("1000.25000000", "JPY")).toBe("JPY\u00a01,000.25");
  });
});
