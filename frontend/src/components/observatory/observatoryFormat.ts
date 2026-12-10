import { formatCompactCurrency, formatMoney, formatNumber, localizeFrequency } from "@/utils/financialFormatters";
import type { ObservatoryCountry, ObservatoryIndicator, ObservatorySnapshot, ObservatoryValue } from "@/types/platform";

export const AMBER_SCALE = ["#493516", "#76501A", "#A36B1F", "#C58A24", "#E5AB36", "#FFDA75"];
export const MISSING_COLOR = "#38434b";
export function countryName(country: ObservatoryCountry, language: string): string {
  const supplied = language === "pt-BR" ? country.namePt : country.nameEn;
  return supplied || country.nameEn || country.iso3;
}
export function indicatorName(indicator: Pick<ObservatoryIndicator, "namePt" | "nameEn">, language: string): string {
  return language === "pt-BR" ? indicator.namePt : indicator.nameEn;
}
export function observatoryValue(value: Pick<ObservatoryValue, "value" | "unit"> | undefined | null, language: string): string {
  if (!value) return language === "pt-BR" ? "Indisponível" : "Unavailable";
  if (value.unit === "USD") return formatCompactCurrency(value.value, "USD", language);
  if (value.unit === "USD/person") return formatMoney(value.value, "USD", language);
  if (value.unit.startsWith("%")) return `${formatNumber(value.value, language, 2, 2)}%`;
  return formatNumber(value.value, language, 0, 0);
}
export function scaleLimits(snapshot: ObservatorySnapshot): [number, number] {
  let min = Number(snapshot.minValue), max = Number(snapshot.maxValue);
  if (snapshot.indicator.scale === "linear") { min = Math.min(0, min); max = Math.max(0, max); }
  return [min, max];
}
export function scaleValue(snapshot: ObservatorySnapshot, ratio: number): number {
  const [min, max] = scaleLimits(snapshot);
  return snapshot.indicator.scale === "log" && min > 0 && max > 0
    ? 10 ** (Math.log10(min) + ratio * (Math.log10(max) - Math.log10(min))) : min + ratio * (max - min);
}
export function countryBand(snapshot: ObservatorySnapshot | undefined, iso3: string): number {
  const raw = snapshot?.values[iso3];
  if (!snapshot || !raw || !Number.isFinite(Number(raw.value))) return -1;
  const value = Number(raw.value);
  const [min, max] = scaleLimits(snapshot);
  const ratio = snapshot.indicator.scale === "log" && min > 0 && max > 0 && value > 0
    ? (Math.log10(value) - Math.log10(min)) / (Math.log10(max) - Math.log10(min) || 1)
    : (value - min) / (max - min || 1);
  return Math.max(0, Math.min(5, Math.floor(ratio * 6)));
}
export function countryColor(snapshot: ObservatorySnapshot | undefined, iso3: string): string {
  return AMBER_SCALE[countryBand(snapshot, iso3)] ?? MISSING_COLOR;
}
export function countryStroke(snapshot: ObservatorySnapshot | undefined, iso3: string): string {
  const color = countryColor(snapshot, iso3);
  return color === MISSING_COLOR ? "#84919B" : AMBER_SCALE.indexOf(color) < 2 ? "#B9A06B" : "#45351F";
}
export function observatoryPeriod(period: string | null, language: string): string {
  if (!period) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return new Date(`${period}T00:00:00Z`).toLocaleDateString(language, { timeZone: "UTC" });
  if (/^\d{4}-\d{2}$/.test(period)) return new Date(`${period}-01T00:00:00Z`).toLocaleDateString(language, { month: "short", year: "numeric", timeZone: "UTC" });
  return period;
}
export function observatoryUnit(unit: string, language: string): string {
  const units: Record<string, [string, string]> = { "USD/person": ["USD por habitante", "USD per person"], "% labour force": ["% da força de trabalho", "% of labour force"], persons: ["habitantes", "persons"], companies: ["empresas", "companies"], "% GDP": ["% do PIB", "% of GDP"], "% p.a.": ["% a.a.", "% p.a."] };
  return units[unit]?.[language === "pt-BR" ? 0 : 1] ?? unit;
}
export function observatoryProvider(provider: string, language: string): string {
  return provider.toLowerCase().replace(/[^a-z]/g, "") === "worldbank" ? language === "pt-BR" ? "Banco Mundial" : "World Bank" : provider;
}
export function observatoryRegion(region: string, language: string): string {
  const regions: Record<string, string> = { "East Asia & Pacific": "Leste Asiático e Pacífico", "Europe & Central Asia": "Europa e Ásia Central", "Latin America": "América Latina", "Latin America & Caribbean": "América Latina e Caribe", "Middle East & North Africa": "Oriente Médio e Norte da África", "Middle East, North Africa, Afghanistan & Pakistan": "Oriente Médio, Norte da África, Afeganistão e Paquistão", "North America": "América do Norte", "South Asia": "Sul da Ásia", "Sub-Saharan Africa": "África Subsaariana", "Africa": "África", "Americas": "Américas", "Asia": "Ásia", "Antarctica": "Antártida", "Other": "Outras regiões" };
  return language === "pt-BR" ? regions[region] ?? region : region;
}
export function observatoryFrequency(frequency: string, language: string): string {
  return frequency.toLowerCase() === "annual" ? language === "pt-BR" ? "Anual" : "Annual" : localizeFrequency(frequency, language);
}
export function observatoryMethodology(id: string, original: string, language: string): string {
  const pt: Record<string, string> = {
    gdp: "PIB em preços correntes, em USD correntes; contas nacionais e estimativas do Banco Mundial; anual, não é PIB real.",
    gdpPerCapita: "USD correntes por habitante; contas nacionais e estimativas populacionais anuais.",
    growth: "Crescimento anual do PIB a preços constantes; metodologias nacionais podem diferir.",
    inflation: "Inflação anual de preços ao consumidor; não é inflação mensal nem uma série nacional móvel de 12 meses.",
    unemployment: "Estimativa modelada da OIT, em percentual da força de trabalho total; anual.",
    population: "Estimativa da população no meio do ano; anual.",
    debt: "Dívida do governo central, não do governo geral consolidado; cobertura limitada.",
    marketCap: "Capitalização das empresas domésticas listadas ao final do ano; exclui fundos de investimento; anual.",
    listedCompanies: "Empresas domésticas listadas; não representa todas as listagens nem o número de bolsas; anual.",
    fdiIn: "Investimento direto líquido recebido no ano; desinvestimentos negativos são legítimos.",
    fdiOut: "Investimento direto líquido realizado no exterior no ano; não é estoque nem relação bilateral.",
    exports: "Exportações anuais de bens e serviços, em USD correntes.",
    imports: "Importações anuais de bens e serviços, em USD correntes.",
    tradeBalance: "Exportações menos importações de bens e serviços nas contas nacionais da fonte; anual.",
    currentAccount: "Conta corrente anual do balanço de pagamentos, em USD correntes; não é a balança comercial.",
    reserves: "Reservas totais incluindo ouro monetário; posição de estoque, não fluxo de capital.",
    policyRate: "Definições nacionais de taxa monetária do BIS; membros da zona do euro utilizam a série comum D.XM. Tradução não oficial do BIS, sem endosso implícito.",
  };
  return language === "pt-BR" ? pt[id] ?? original : original;
}
