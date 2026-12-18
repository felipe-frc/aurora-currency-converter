import { describe, expect, it } from "vitest";
import { invertRate, multiplyCurrency } from "./currencyCalculations";
import { formatCurrency } from "./formatCurrency";
import { formatExchangeRate } from "./financialFormatters";

describe("cached monetary conversion", () => {
  it("preserves decimal precision, currency minor units and midpoint-to-even", () => {
    expect(multiplyCurrency("1", "1.005", "USD")).toBe("1.00");
    expect(multiplyCurrency("1", "1.015", "USD")).toBe("1.02");
    expect(multiplyCurrency("1", "1.005", "USD", "AwayFromZero")).toBe("1.01");
    expect(multiplyCurrency("1000", "160.855", "JPY")).toBe("160855");
    expect(multiplyCurrency("1000000000000", "9.12345678", "USD")).toBe("9123456780000.00");
    expect(multiplyCurrency(".5", "1e-2", "USD")).toBe("0.00");
    expect(multiplyCurrency("0.1", "0.2", "USD")).toBe("0.02");
  });
  it("rejects invalid decimals and preserves exact formatting of large decimal strings", () => {
    expect(() => multiplyCurrency("-1", "1", "USD")).toThrow();
    expect(() => multiplyCurrency("1", "NaN", "USD")).toThrow();
    expect(formatCurrency("9007199254740993.25", "USD", "en-US")).toBe("$9,007,199,254,740,993.25");
  });
  it("computes exact decimal inverse rates and adapts display precision to rate magnitude", () => {
    expect(invertRate("0.2")).toBe("5");
    expect(invertRate("5")).toBe("0.2");
    expect(invertRate("5.5626", 8)).toBe("0.17977205");
    expect(() => invertRate("0")).toThrow();
    expect(formatExchangeRate("150.25", "pt-BR")).toBe("150,25");
    expect(formatExchangeRate("5.5626", "pt-BR")).toBe("5,5626");
    expect(formatExchangeRate("0.006655", "pt-BR")).toBe("0,006655");
    expect(formatExchangeRate("0.0007412", "en-US")).toBe("0.0007412");
  });
});
