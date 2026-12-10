import { describe, expect, it } from "vitest";
import { centres, countries } from "../../../../backend/src/Aurora.Application/Observatory/Data/world-countries.json";

describe("verified market catalogue", () => {
  it("covers every mapped centre with an explicit embedding policy and a complete index identifier", () => {
    expect(centres).toHaveLength(12);
    expect(new Set(centres.map(centre => centre.iso3)).size).toBe(centres.length);
    for (const centre of centres) {
      expect(countries.some(country => country.iso3 === centre.iso3)).toBe(true);
      expect(centre.symbol).toMatch(/^[A-Z0-9_]+:[A-Z0-9_.!]+$/);
      expect(centre.market.name).toBeTruthy();
      expect(["verified", "restricted"]).toContain(centre.market.embed);
      expect(["index", "cfd"]).toContain(centre.market.instrument);
      expect(centre.market.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const symbol = centre.market.widgetSymbol ?? centre.symbol;
      expect(symbol).toMatch(/^[A-Z0-9_]+:[A-Z0-9_.!]+$/);
      expect(symbol).not.toMatch(/AAPL/);
      if (centre.market.instrument === "cfd") expect(centre.market.provider).toBeTruthy();
    }
    expect(centres.filter(centre => centre.market.embed === "verified")).toHaveLength(8);
    expect(centres.filter(centre => centre.market.embed === "restricted").map(centre => centre.iso3).sort()).toEqual(["ARE", "AUS", "GBR", "IND"]);
  });

  it("uses an identified S&P 500 CFD and explicitly withholds the restricted Nifty 50 feed", () => {
    expect(centres.find(centre => centre.iso3 === "USA")).toMatchObject({ symbol: "SP:SPX", market: { name: "S&P 500", widgetSymbol: "FOREXCOM:SPX500", instrument: "cfd", provider: "FOREX.com", embed: "verified" } });
    expect(centres.find(centre => centre.iso3 === "IND")).toMatchObject({ symbol: "NSE:NIFTY", market: { name: "Nifty 50", instrument: "index", embed: "restricted" } });
  });
});
