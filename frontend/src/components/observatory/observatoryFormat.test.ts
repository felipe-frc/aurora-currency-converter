import { describe, expect, it } from "vitest";
import { AMBER_SCALE, MISSING_COLOR, countryColor, countryName, filterCountries, countryStroke, indicatorName, observatoryFrequency, observatoryMethodology, observatoryPeriod, observatoryProvider, observatoryRegion, observatoryUnit, observatoryValue, scaleLimits, scaleValue } from "./observatoryFormat";
import { brazil, gdp, snapshot } from "@/test/observatoryFixtures";

describe("observatory financial semantics", () => {
  it("prioritizes exact ISO matches over substrings in either language", () => {
    const spain = { ...brazil, iso3: "ESP", iso2: "ES", namePt: "Espanha", nameEn: "Spain" };
    const panama = { ...brazil, iso3: "PAN", iso2: "PA", namePt: "Panamá", nameEn: "Panama" };
    for (const locale of ["pt-BR", "en-US"]) {
      expect(filterCountries([spain, panama], " PAN ", locale)).toEqual([panama, spain]);
      expect(filterCountries([spain, panama], "pa", locale)[0]).toBe(panama);
    }
  });

  it("localizes presentation without translating series codes, losing date periods or separating equivalent values", () => {
    expect(countryStroke(snapshot, "BRA")).toBe("#efc677");
    expect(countryStroke(snapshot, "USA")).toBe("#ffd58a");
    expect(countryStroke(undefined, "BRA")).toBe("#c6a66e");
    expect(observatoryProvider("WorldBank", "pt-BR")).toBe("Banco Mundial");
    expect(observatoryProvider("World Bank", "en-US")).toBe("World Bank");
    expect(observatoryProvider("BIS", "pt-BR")).toBe("BIS");
    expect(observatoryRegion("East Asia & Pacific", "pt-BR")).toBe("Leste Asiático e Pacífico");
    expect(observatoryRegion("Asia", "en-US")).toBe("Asia");
    expect(observatoryRegion("Unknown", "pt-BR")).toBe("Unknown");
    expect(observatoryUnit("USD/person", "pt-BR")).toBe("USD por habitante");
    expect(observatoryUnit("persons", "pt-BR")).toBe("habitantes");
    expect(observatoryUnit("companies", "en-US")).toBe("companies");
    expect(observatoryUnit("USD", "pt-BR")).toBe("USD");
    expect(observatoryPeriod("2026-12-04", "pt-BR")).toBe("04/12/2026");
    expect(observatoryPeriod("2026-12", "en-US")).toBe("Dec 2026");
    expect(observatoryPeriod("2024", "pt-BR")).toBe("2024");
    expect(observatoryPeriod(null, "pt-BR")).toBe("");
    expect(observatoryFrequency("annual", "pt-BR")).toBe("Anual");
    expect(observatoryFrequency("annual", "en-US")).toBe("Annual");
    expect(observatoryFrequency("daily", "pt-BR")).toBe("Diário");
    expect(observatoryMethodology("policyRate", "original", "pt-BR")).toContain("D.XM");
    expect(observatoryMethodology("newSeries", "original", "pt-BR")).toBe("original");
    expect(observatoryMethodology("gdp", "original", "en-US")).toBe("original");
  });
  it("separates missing, zero and signed values, and uses logarithms only for positive layers", () => {
    expect(countryColor(undefined, "BRA")).toBe(MISSING_COLOR);
    expect(countryColor(snapshot, "XXX")).toBe(MISSING_COLOR);
    expect(countryColor({ ...snapshot, values: { BRA: { ...snapshot.values.BRA, value: "NaN" } } }, "BRA")).toBe(MISSING_COLOR);
    expect(countryColor(snapshot, "BRA")).toBe(AMBER_SCALE[0]);
    expect(countryColor(snapshot, "USA")).toBe(AMBER_SCALE[5]);
    expect(scaleValue(snapshot, .5)).toBeCloseTo(Math.sqrt(Number(snapshot.minValue) * Number(snapshot.maxValue)), -1);
    const signed = { ...snapshot, indicator: { ...gdp, scale: "linear" as const }, minValue: "-10", maxValue: "10", values: { BRA: { ...snapshot.values.BRA, value: "0" } } };
    expect(scaleLimits(signed)).toEqual([-10, 10]);
    expect(scaleValue(signed, .5)).toBe(0);
    expect(countryColor(signed, "BRA")).toBe("#b8bdc5");
    expect(scaleLimits({ ...signed, minValue: "5" })).toEqual([0, 10]);
    expect(scaleLimits({ ...signed, maxValue: "-5" })).toEqual([-10, 0]);
    expect(countryColor({ ...signed, minValue: "0", maxValue: "0" }, "BRA")).toBe(AMBER_SCALE[0]);
  });
  it("formats national names, units and empty states without modifying stored precision", () => {
    expect(countryName(brazil, "pt-BR")).toBe("Brasil");
    expect(countryName(brazil, "en-US")).toBe("Brazil");
    expect(countryName({ ...brazil, namePt: "", nameEn: "" }, "pt-BR")).toBe("BRA");
    expect(indicatorName(gdp, "en-US")).toBe("Nominal GDP");
    expect(observatoryValue(null, "pt-BR")).toBe("Indisponível");
    expect(observatoryValue(null, "en-US")).toBe("Unavailable");
    expect(observatoryValue({ value: "1.23", unit: "% GDP" }, "pt-BR")).toBe("1,23%");
    expect(observatoryValue({ value: "1234", unit: "persons" }, "en-US")).toBe("1,234");
    expect(observatoryValue({ value: "1234.56", unit: "USD/person" }, "en-US")).toContain("1,234.56");
    expect(observatoryValue(snapshot.values.BRA, "pt-BR")).toContain("tri");
    expect(snapshot.values.BRA.value).toBe("2180000000000.12345678");
  });
});
