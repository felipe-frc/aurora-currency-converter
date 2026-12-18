import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { countryFlagUrl, currencyFlagUrl, currencyFlagRegion, localCountryFlags } from "./flags";

const catalogue = JSON.parse(readFileSync(resolve("../backend/src/Aurora.Application/Observatory/Data/world-countries.json"), "utf8")) as { countries: { iso2: string; iso3: string; hasGeometry: boolean }[] };
const withoutCommonFlag = new Set(["", "AQ", "JG"]);

describe("local country flags", () => {
  it("covers every eligible economy and mapped territory in the real geography catalogue", () => {
    const eligible = catalogue.countries.filter(country => !withoutCommonFlag.has(country.iso2));
    expect(eligible).toHaveLength(220);
    expect(Object.keys(localCountryFlags).sort()).toEqual(eligible.map(country => country.iso2).sort());
    for (const country of eligible) {
      expect(countryFlagUrl(country.iso2), country.iso3).toBeTruthy();
      expect(countryFlagUrl(country.iso2), country.iso3).not.toMatch(/^https?:/);
    }
    for (const country of catalogue.countries.filter(country => country.hasGeometry && !withoutCommonFlag.has(country.iso2))) {
      expect(countryFlagUrl(country.iso2), country.iso3).toBeTruthy();
    }
  });

  it("resolves problematic and special-format flags without confusing countries and currencies", () => {
    for (const code of ["ML", "BR", "CN", "NG", "CA", "CH", "NP", "XK"]) expect(countryFlagUrl(code)).toBeTruthy();
    expect(countryFlagUrl(" br ")).toBe(countryFlagUrl("BR"));
    for (const code of ["", "AQ", "JG", "ZZ", "BRA", "USD", "../BR"]) expect(countryFlagUrl(code)).toBeUndefined();
  });

  it("keeps native square, rectangular and Nepalese proportions in the actual SVG assets", () => {
    const ratio = (code: string) => {
      const text = readFileSync(resolve(`src/assets/flags/${code}.svg`), "utf8");
      const box = text.match(/viewBox="([^"]+)"/)![1].split(/\s+/).map(Number);
      return box[2] / box[3];
    };
    expect(ratio("ch")).toBe(1);
    expect(ratio("br")).toBeCloseTo(10 / 7);
    expect(ratio("ca")).toBe(2);
    expect(ratio("cn")).toBe(1.5);
    expect(ratio("ng")).toBe(2);
    expect(ratio("np")).toBeLessThan(1);
    expect(ratio("qa")).toBeCloseTo(28 / 11);
  });
});

it("provides local original currency flags without assigning a territory to currency unions", () => {
  expect(currencyFlagRegion("USD")).toBe("US");
  expect(currencyFlagUrl("USD")).toBe(countryFlagUrl("US"));
  expect(currencyFlagUrl("EUR")).toBeTruthy();
  expect(currencyFlagUrl("EUR")).not.toMatch(/^https?:/);
  expect(countryFlagUrl("EU")).toBeUndefined();
  expect(currencyFlagUrl("XAF")).toBeUndefined();
  expect(currencyFlagRegion("XOF")).toBeUndefined();
});
