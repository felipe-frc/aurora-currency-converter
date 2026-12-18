import { FinancialSeriesChart } from "@/components/charts/FinancialSeriesChart";
import { FlagImage } from "@/components/currency/FlagImage";
import { PageHeader } from "@/components/portal/PageHeader";
import {
  BackendUnavailableBanner,
  EmptyCard,
  ErrorCard,
  FavoriteToggleButton,
  LoadingCard,
  ProvenanceBar,
} from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { usePortalFavorites } from "@/hooks/usePortalFavorites";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import type { EconomicIndicatorSummary } from "@/types/platform";
import { downloadCsv } from "@/utils/csvExport";
import {
  formatIndicatorDisplay,
  formatUtcDate,
  localizeFrequency,
  localizeIndicatorUnit,
} from "@/utils/financialFormatters";
import { useQuery } from "@tanstack/react-query";
import { Download, Landmark as PageIcon } from "lucide-react";
import { useMemo, useState } from "react";

type EconCategoryKey = "monetary" | "inflation" | "activity" | "labor" | "other";

const CATEGORY_ORDER: EconCategoryKey[] = ["monetary", "inflation", "activity", "labor", "other"];

const CATEGORY_LABELS: Record<EconCategoryKey, { pt: string; en: string }> = {
  monetary: { pt: "Política Monetária e Juros", en: "Monetary Policy & Rates" },
  inflation: { pt: "Inflação e Preços", en: "Inflation & Prices" },
  activity: { pt: "Atividade Econômica e PIB", en: "Economic Activity & GDP" },
  labor: { pt: "Mercado de Trabalho e Renda", en: "Labor Market & Income" },
  other: { pt: "Outros Indicadores", en: "Other Indicators" },
};

const FLAGSHIP_CODES = new Set([
  "BR_SELIC_TARGET",
  "BR_IPCA_12M",
  "US_BIS_POLICY_RATE",
  "EU_ECB_DFR_RATE",
  "US_BEA_GDP_NOMINAL",
  "US_BLS_UNEMPLOYMENT",
]);

function classifyIndicator(ind: EconomicIndicatorSummary): EconCategoryKey {
  const code = ind.code.toUpperCase();
  if (code.includes("SELIC") || code.includes("CDI") || code.includes("RATE") || code.includes("DFR") || code.includes("MRO") || code.includes("POLICY")) {
    return "monetary";
  }
  if (code.includes("IPCA") || code.includes("IGPM") || code.includes("CPI") || code.includes("PPI") || code.includes("PCE") || code.includes("HICP") || code.includes("INFL")) {
    return "inflation";
  }
  if (code.includes("GDP") || code.includes("PIB") || code.includes("CONSUMP")) {
    return "activity";
  }
  if (code.includes("UNEMP") || code.includes("PAYROLL") || code.includes("WAGE") || code.includes("INCOME") || code.includes("LABOR")) {
    return "labor";
  }
  return "other";
}

function getCountryFlagCode(country: string): string | null {
  const upper = country.toUpperCase();
  if (upper === "BR" || upper === "US" || upper === "EU") return upper;
  return null;
}

export default function EconomicsPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();

  const initialCode = new URLSearchParams(window.location.search).get("code");
  const [countryFilter, setCountryFilter] = useState("ALL");
  const [selectedCode, setSelectedCode] = useState(initialCode || "BR_SELIC_TARGET");
  const [nowMs] = useState(() => Date.now());

  const toDate = new Date(nowMs).toISOString().slice(0, 10);

  const listQuery = useQuery({
    queryKey: ["economics", "indicators"],
    queryFn: ({ signal }) => platformApi.getEconomicIndicators(signal),
    enabled: backendEnabled,
  });

  const filtered = useMemo(
    () =>
      (listQuery.data ?? []).filter(
        (item) => countryFilter === "ALL" || item.country === countryFilter
      ),
    [listQuery.data, countryFilter]
  );

  const grouped = useMemo(() => {
    const map = new Map<EconCategoryKey, EconomicIndicatorSummary[]>();
    for (const key of CATEGORY_ORDER) map.set(key, []);
    for (const item of filtered) {
      map.get(classifyIndicator(item))!.push(item);
    }
    for (const [, list] of map) {
      list.sort((a, b) => Number(FLAGSHIP_CODES.has(b.code)) - Number(FLAGSHIP_CODES.has(a.code)));
    }
    return CATEGORY_ORDER.map((key) => ({ key, items: map.get(key)! })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const activeCode = (listQuery.data ?? []).some((i) => i.code === selectedCode)
    ? selectedCode
    : (filtered[0]?.code ?? listQuery.data?.[0]?.code ?? selectedCode);

  const selectedObservation = listQuery.data?.find(item => item.code === activeCode);
  const historyWindowDays = useMemo(() => {
    const freq = (selectedObservation?.frequency ?? "").toLowerCase();
    if (freq === "historical" || freq === "annual") return 365 * 9;
    if (freq === "quarterly") return 365 * 5;
    return 365 * 3;
  }, [selectedObservation?.frequency]);
  const fromDate = new Date(nowMs - historyWindowDays * 86400_000).toISOString().slice(0, 10);

  const historyQuery = useQuery({
    queryKey: ["economics", "history", activeCode, fromDate, toDate],
    queryFn: ({ signal }) => platformApi.getAllEconomicHistory(activeCode, fromDate, toDate, signal),
    enabled: backendEnabled && Boolean(activeCode),
  });

  // Ignore stale response from a previously selected indicator during rapid switching
  const activeHistory =
    historyQuery.data?.indicatorCode === activeCode ? historyQuery.data : undefined;

  const selectedDisplay = selectedObservation ? formatIndicatorDisplay(selectedObservation.value, selectedObservation.unit, selectedObservation.code, language) : undefined;

  const handleExport = () => {
    if (!activeHistory) return;
    downloadCsv(
      `meridian-econ-${activeHistory.indicatorCode}.csv`,
      ["ReferenceDate", "Indicator", "Value", "Unit", "Frequency", "Provider"],
      activeHistory.points.map((p) => [
        p.referenceDate,
        activeHistory.indicatorCode,
        p.value,
        activeHistory.unit,
        activeHistory.frequency,
        activeHistory.provider,
      ])
    );
  };

  return (
    <div className="intelligence-page page-economics">
      <PageHeader title={t.economics.title} description={t.economics.subtitle} eyebrow={isPt ? "Inteligência macro" : "Macro intelligence"} icon={PageIcon}><div className="flex flex-wrap items-center gap-2" role="group" aria-label={isPt ? "Filtrar por economia" : "Filter by economy"}>
        {["ALL", "BR", "US", "EU"].map((c) => {
          const flagCode = getCountryFlagCode(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={countryFilter === c}
              onClick={() => setCountryFilter(c)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${countryFilter === c
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
            >
              {flagCode && <FlagImage countryCode={flagCode} original decorative />}
              <span>{c === "ALL" ? t.economics.allCountries : c}</span>
            </button>
          );
        })}
      </div></PageHeader>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : listQuery.isLoading ? (
        <LoadingCard label={isPt ? "Carregando indicadores macroeconômicos…" : "Loading macroeconomic indicators…"} />
      ) : listQuery.error ? (
        <ErrorCard message={(listQuery.error as Error).message} onRetry={() => void listQuery.refetch()} />
      ) : (
        <div className="research-workspace"><section className="financial-surface research-chart">
          {historyQuery.isFetching && !activeHistory ? (
            <LoadingCard label={isPt ? "Carregando série histórica…" : "Loading historical series…"} />
          ) : historyQuery.error ? (
            <ErrorCard message={(historyQuery.error as Error).message} onRetry={() => void historyQuery.refetch()} />
          ) : activeHistory && activeHistory.points.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-foreground">
                  {t.economics.historyTitle}:{" "}
                  {activeHistory.names[language] ?? activeHistory.indicatorCode}
                </h2>
                <button
                  type="button"
                  onClick={handleExport}
                  className="action-button"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.exportCsv}
                </button>
              </div>
              {selectedObservation && selectedDisplay && <div className="research-reading"><div><span>{isPt ? "Última observação disponível" : "Latest available observation"}</span><strong>{selectedDisplay.formattedValue} <small>{selectedDisplay.formattedUnit}</small></strong></div><p>{formatUtcDate(selectedObservation.referenceDate, language, "medium")} · {localizeFrequency(selectedObservation.frequency, language)}</p></div>}
              <FinancialSeriesChart
                solid
                title={activeHistory.names[language] ?? activeHistory.indicatorCode}
                seriesLabel={activeHistory.names[language] ?? activeHistory.indicatorCode}
                points={activeHistory.points.map((p) => ({
                  time: p.referenceDate,
                  value: Number(p.value),
                }))}
                unit={`${localizeIndicatorUnit(activeHistory.unit, language)} · ${localizeFrequency(activeHistory.frequency, language)}`}


              />
              <ProvenanceBar
                provider={activeHistory.provider}
                attribution={activeHistory.attribution}
              />
            </>
          ) : activeHistory ? (
            <EmptyCard
              message={
                isPt
                  ? "Sem observações históricas disponíveis para este indicador no período."
                  : "No historical observations available for this indicator in the selected window."
              }
            />
          ) : null}
        </section><aside className="research-library">{grouped.length === 0 ? (
          <EmptyCard
            message={
              isPt
                ? "Nenhum indicador disponível para o filtro atual."
                : "No economic indicators available for the current filter."
            }
          />
        ) : (
          <div className="space-y-6">
            {grouped.map((group) => (
              <section key={group.key} className="space-y-3">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  {isPt ? CATEGORY_LABELS[group.key].pt : CATEGORY_LABELS[group.key].en}
                </h2>
                <div className="indicator-library-list">
                  {group.items.map((ind) => {
                    const name = ind.names[language] ?? ind.names["en-US"] ?? ind.code;
                    const canonicalId = `ECON:${ind.country}:${ind.code}`;
                    const isSelected = activeCode === ind.code;
                    const flagCode = getCountryFlagCode(ind.country);
                    const display = formatIndicatorDisplay(ind.value, ind.unit, ind.code, language);
                    return (
                      <div
                        key={ind.code}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        className="indicator-row"
                        onClick={() => setSelectedCode(ind.code)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedCode(ind.code);
                          }
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                              {flagCode && <FlagImage countryCode={flagCode} original decorative />}
                              <span>{ind.country} · {localizeFrequency(ind.frequency, language)} · {ind.provider}</span>
                            </span>
                            <h3 className="mt-1 text-sm font-semibold text-foreground">{name}</h3>
                          </div>
                          <div onClick={(e) => e.stopPropagation()}>
                            <FavoriteToggleButton
                              active={isFavorite(canonicalId)}
                              label={isPt ? `Favoritar ${name}` : `Favorite ${name}`}
                              onClick={() =>
                                toggleFavorite({
                                  canonicalId,
                                  symbol: ind.code,
                                  name,
                                  assetClass: "EconomicIndicator",
                                  route: `/economics?code=${encodeURIComponent(ind.code)}`,
                                })
                              }
                            />
                          </div>
                        </div>
                        <p className="mt-2 text-2xl font-bold tabular-nums text-foreground">
                          {display.formattedValue}{" "}
                          {display.formattedUnit && (
                            <span className="text-xs font-normal text-muted-foreground">{display.formattedUnit}</span>
                          )}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Ref: {formatUtcDate(ind.referenceDate, language, "medium")} · {ind.attribution}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}</aside></div>
      )}
    </div>
  );
}
