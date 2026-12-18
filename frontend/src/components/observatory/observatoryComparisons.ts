import type { ObservatoryCountry, ObservatorySnapshot, ObservatoryValue } from "@/types/platform";

export interface RankedEconomy {
  country: ObservatoryCountry;
  observation: ObservatoryValue;
  amount: number;
  rank: number;
}
export interface SnapshotComparison {
  period: string | null;
  rows: readonly RankedEconomy[];
  positions: ReadonlyMap<string, number>;
  eligible: number;
  missing: number;
  otherPeriods: number;
  excluded: number;
  reason: "incomparable" | "insufficient" | null;
}
export interface RegionSegment {
  region: string;
  value: string;
  share: number;
  start: number;
  economies: number;
  color: string;
}
export interface RegionalSample {
  comparison: SnapshotComparison;
  segments: readonly RegionSegment[];
  total: string;
}

// ISO identities come from the existing economic geography catalogue, never
// from source aggregates such as WLD. Cached once per immutable query result.
const comparisons = new WeakMap<ObservatorySnapshot, SnapshotComparison>();
const distributions = new WeakMap<ObservatorySnapshot, RegionalSample>();
const regionColors: Record<string, string> = {
  "East Asia & Pacific": "#539EFF",
  "Europe & Central Asia": "#2563EB",
  "Latin America & Caribbean": "#D4A85E",
  "Latin America": "#D4A85E",
  "Middle East & North Africa": "#B07936",
  "Middle East, North Africa, Afghanistan & Pakistan": "#B07936",
  "North America": "#B8BDC5",
  "South Asia": "#79BBCE",
  "Sub-Saharan Africa": "#F6D997",
};
function decimal(raw: string): { coefficient: bigint; scale: number } | undefined {
  if (!/^-?\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw))) return;
  const [whole, fraction = ""] = raw.split(".");
  return { coefficient: BigInt(`${whole}${fraction}`), scale: fraction.length };
}
function compareDecimal(a: string, b: string): number {
  const left = decimal(a)!, right = decimal(b)!, scale = Math.max(left.scale, right.scale);
  const difference = left.coefficient * 10n ** BigInt(scale - left.scale)
    - right.coefficient * 10n ** BigInt(scale - right.scale);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}
function sumDecimal(values: readonly string[]): string {
  const numbers = values.map(raw => decimal(raw)!);
  const scale = Math.max(0, ...numbers.map(value => value.scale));
  const total = numbers.reduce(
    (sum, value) => sum + value.coefficient * 10n ** BigInt(scale - value.scale),
    0n,
  );
  if (!scale) return String(total);
  const digits = String(total).padStart(scale + 1, "0");
  return `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/\.?0+$/, "");
}

/** A common-year cohort, not a ranking of mixed latest observations. Ties use dense rank. */
export function compareSnapshot(snapshot: ObservatorySnapshot): SnapshotComparison {
  const cached = comparisons.get(snapshot);
  if (cached) return cached;
  const countries = new Map(snapshot.countries
    .filter(country => country.worldBank && /^[A-Z]{2}$/.test(country.iso2) && /^[A-Z]{3}$/.test(country.iso3))
    .map(country => [country.iso3, country]));
  const model: SnapshotComparison = {
    period: null,
    rows: [],
    positions: new Map(),
    eligible: countries.size,
    missing: countries.size,
    otherPeriods: 0,
    excluded: 0,
    reason: "incomparable",
  };
  // BIS national definitions and the repeated euro-area series do not form a
  // sufficiently comparable global economic ranking.
  if (snapshot.indicator.providerSlug !== "world-bank") {
    comparisons.set(snapshot, model);
    return model;
  }
  const cohorts = new Map<string, Omit<RankedEconomy, "rank">[]>();
  let valid = 0;
  for (const [iso3, observation] of Object.entries(snapshot.values)) {
    const country = countries.get(iso3), amount = Number(observation.value);
    if (!country || !decimal(observation.value) || !/^\d{4}$/.test(observation.period)
      || observation.unit !== snapshot.indicator.unit
      || observation.sourceSeries !== snapshot.indicator.sourceCode
      || observation.provider.toLowerCase().replace(/[^a-z]/g, "") !== "worldbank"
      || observation.frequency.toLowerCase() !== "annual"
      || observation.kind !== snapshot.indicator.kind
      || (snapshot.indicator.scale === "log" && amount < 0)) {
      model.excluded++;
      continue;
    }
    const cohort = cohorts.get(observation.period) ?? [];
    cohort.push({ country, observation, amount });
    cohorts.set(observation.period, cohort);
    valid++;
  }
  // Maximise actual comparable coverage; use the newer year only to break a
  // coverage tie. The latest-only API cannot reconstruct missing older years.
  const chosen = [...cohorts].sort(([a, left], [b, right]) => right.length - left.length || b.localeCompare(a))[0];
  model.missing = countries.size - valid;
  if (chosen) {
    const [period, cohort] = chosen;
    cohort.sort((a, b) => compareDecimal(b.observation.value, a.observation.value)
      || a.country.iso3.localeCompare(b.country.iso3));
    let rank = 0, previous: string | undefined;
    const rows = cohort.map(row => {
      if (previous === undefined || compareDecimal(row.observation.value, previous)) rank++;
      previous = row.observation.value;
      return { ...row, rank };
    });
    model.period = period;
    model.rows = rows;
    model.otherPeriods = valid - rows.length;
    model.reason = rows.length >= 2 ? null : "insufficient";
    model.positions = new Map(model.reason ? [] : rows.map(row => [row.country.iso3, row.rank]));
  } else model.reason = "insufficient";
  comparisons.set(snapshot, model);
  return model;
}

/** GDP/population shares refer only to the covered, common-year sample. */
export function aggregateRegions(snapshot: ObservatorySnapshot): RegionalSample {
  const cached = distributions.get(snapshot);
  if (cached) return cached;
  const comparison = compareSnapshot(snapshot);
  const model: RegionalSample = { comparison, segments: [], total: "0" };
  const expected = snapshot.indicator.id === "gdp" ? "USD" : snapshot.indicator.id === "population" ? "persons" : null;
  if (!expected || expected !== snapshot.indicator.unit || comparison.reason || comparison.rows.some(row => row.amount < 0)) {
    distributions.set(snapshot, model);
    return model;
  }
  const groups = new Map<string, RankedEconomy[]>();
  for (const row of comparison.rows) {
    const region = row.country.region || "Other", group = groups.get(region) ?? [];
    group.push(row);
    groups.set(region, group);
  }
  model.total = sumDecimal(comparison.rows.map(row => row.observation.value));
  const total = Number(model.total);
  let start = 0;
  model.segments = [...groups].map(([region, rows]) => {
    const value = sumDecimal(rows.map(row => row.observation.value));
    return {
      region,
      value,
      share: total > 0 ? Number(value) / total : 0,
      economies: rows.length,
      color: regionColors[region] ?? "#98A5B3",
    };
  }).sort((a, b) => b.share - a.share || a.region.localeCompare(b.region)).map(segment => {
    const result = { ...segment, start };
    start += segment.share;
    return result;
  });
  distributions.set(snapshot, model);
  return model;
}
