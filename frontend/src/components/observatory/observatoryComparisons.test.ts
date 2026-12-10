import { describe, expect, it } from "vitest";
import type { ObservatoryCountry, ObservatorySnapshot } from "@/types/platform";
import { brazil, gdp, observation, snapshot, usa } from "@/test/observatoryFixtures";
import { aggregateRegions, compareSnapshot } from "./observatoryComparisons";

function country(iso3: string, iso2: string, region = "North America"): ObservatoryCountry { return { ...brazil, iso3, iso2, region }; }
function sample(values: Record<string, string>, overrides: Partial<ObservatorySnapshot> = {}): ObservatorySnapshot {
  return { ...snapshot, countries: [brazil, { ...usa, region: "North America" }, country("CAN", "CA"), country("CHN", "CN", "East Asia & Pacific")], values: Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { ...observation, value }])), ...overrides };
}

describe("comparable cached observatory samples", () => {
  it("uses a common annual cohort with maximum actual coverage, newer year only breaking ties", () => {
    const data = sample({ BRA: "1", USA: "2", CAN: "3", CHN: "4" });
    data.values.BRA = { ...data.values.BRA, period: "2025" };
    const comparison = compareSnapshot(data);
    expect(comparison.period).toBe("2024");
    expect(comparison.rows.map(row => row.country.iso3)).toEqual(["CHN", "CAN", "USA"]);
    expect(comparison.positions.has("BRA")).toBe(false);
    expect(comparison.otherPeriods).toBe(1);
    expect(comparison.missing).toBe(0);
    expect(compareSnapshot(data)).toBe(comparison);
    const tie = sample({ BRA: "1", USA: "2", CAN: "3", CHN: "4" });
    tie.values.BRA.period = tie.values.USA.period = "2025";
    expect(compareSnapshot(tie).period).toBe("2025");
  });

  it("preserves exact decimal ordering and dense tie ranks without rounding financial values", () => {
    const data = sample({ BRA: "2180000000000.12345678", USA: "2180000000000.12345679", CAN: "2180000000000.123456790", CHN: "0" });
    const comparison = compareSnapshot(data);
    expect(comparison.rows.map(row => [row.country.iso3, row.rank])).toEqual([["CAN", 1], ["USA", 1], ["BRA", 2], ["CHN", 3]]);
    expect(data.values.BRA.value).toBe("2180000000000.12345678");
    expect(comparison.positions.get("BRA")).toBe(2);
  });

  it("excludes aggregates, noncatalogue and duplicate identities, unavailable values and incompatible provenance", () => {
    const data = sample({ BRA: "0", USA: "3", CAN: "NaN", CHN: "4", WLD: "999999", ZZZ: "99999" });
    data.countries.push({ ...data.countries[0] }, { ...country("WLD", ""), worldBank: false });
    data.values.USA.unit = "EUR";
    data.values.CHN.sourceSeries = "OTHER.SERIES";
    const comparison = compareSnapshot(data);
    expect(comparison.eligible).toBe(4);
    expect(comparison.rows).toHaveLength(1);
    expect(comparison.rows[0].amount).toBe(0);
    expect(comparison.missing).toBe(3);
    expect(comparison.excluded).toBe(5);
    expect(comparison.reason).toBe("insufficient");
    expect(comparison.positions.size).toBe(0);
  });

  it("rejects mixed units, provider, frequency, series kind and nonannual references", () => {
    const data = sample({ BRA: "1", USA: "2", CAN: "3", CHN: "4" });
    data.values.BRA.provider = "Other bank";
    data.values.USA.frequency = "daily";
    data.values.CAN.kind = "projection";
    data.values.CHN.period = "2024-12-31";
    expect(compareSnapshot(data).rows).toHaveLength(0);
    expect(compareSnapshot(data).missing).toBe(4);
    expect(compareSnapshot({ ...snapshot, indicator: { ...gdp, providerSlug: "bis-data" } }).reason).toBe("incomparable");
  });

  it("preserves zero and signed observations for linear flows, without inventing negative log values", () => {
    const flow = sample({ BRA: "-8", USA: "0", CAN: "-4" }, { indicator: { ...gdp, scale: "linear" } });
    expect(compareSnapshot(flow).rows.map(row => row.amount)).toEqual([0, -4, -8]);
    expect(compareSnapshot(sample({ BRA: "-1", USA: "1", CAN: "2" })).rows.map(row => row.amount)).toEqual([2, 1]);
  });

  it("sums a common-year regional sample exactly, excludes outside years and never uses a world aggregate", () => {
    const data = sample({ BRA: "10.00000001", USA: "20.00000002", CAN: "30.00000003", CHN: "90", WLD: "9999" });
    data.values.CHN.period = "2025";
    const sampleData = aggregateRegions(data);
    expect(sampleData.total).toBe("60.00000006");
    expect(sampleData.segments.map(segment => [segment.region, segment.value, segment.economies])).toEqual([["North America", "50.00000005", 2], ["Latin America", "10.00000001", 1]]);
    expect(sampleData.segments.reduce((sum, segment) => sum + segment.share, 0)).toBeCloseTo(1);
    expect(sampleData.comparison.otherPeriods).toBe(1);
    expect(aggregateRegions(data)).toBe(sampleData);
  });

  it("aggregates population with original estimates and rejects inappropriate or negative distributions", () => {
    const data = sample({ BRA: "100", USA: "300" }, { indicator: { ...gdp, id: "population", unit: "persons", kind: "estimate", sourceCode: "SP.POP.TOTL" } });
    Object.values(data.values).forEach(value => { value.unit = "persons"; value.kind = "estimate"; value.sourceSeries = "SP.POP.TOTL"; });
    expect(aggregateRegions(data).total).toBe("400");
    expect(aggregateRegions(data).segments[0].share).toBe(.75);
    expect(aggregateRegions({ ...data, indicator: { ...data.indicator, id: "growth" } }).segments).toEqual([]);
    expect(aggregateRegions(sample({ BRA: "-1", USA: "3" }, { indicator: { ...gdp, scale: "linear" } })).segments).toEqual([]);
    expect(aggregateRegions(sample({ BRA: "0", USA: "0" })).segments.every(segment => segment.share === 0)).toBe(true);
  });
});
