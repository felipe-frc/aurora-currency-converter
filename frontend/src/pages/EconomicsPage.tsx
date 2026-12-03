import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { FinancialSeriesChart } from "@/components/charts/FinancialSeriesChart";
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
import { downloadCsv } from "@/utils/csvExport";
import {
  formatIndicatorDisplay,
  localizeFrequency,
  localizeIndicatorUnit,
} from "@/utils/financialFormatters";

export default function EconomicsPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();

  const [countryFilter, setCountryFilter] = useState("ALL");
  const [selectedCode, setSelectedCode] = useState("BR_SELIC_TARGET");
  const [nowMs] = useState(() => Date.now());

  const toDate = new Date(nowMs).toISOString().slice(0, 10);
  const fromDate = new Date(nowMs - 365 * 3 * 86400_000).toISOString().slice(0, 10);

  const listQuery = useQuery({
    queryKey: ["economics", "indicators"],
    queryFn: ({ signal }) => platformApi.getEconomicIndicators(signal),
    enabled: backendEnabled,
  });

  const historyQuery = useQuery({
    queryKey: ["economics", "history", selectedCode, fromDate, toDate],
    queryFn: ({ signal }) => platformApi.getAllEconomicHistory(selectedCode, fromDate, toDate, signal),
    enabled: backendEnabled && Boolean(selectedCode),
  });

  const filtered = (listQuery.data ?? []).filter(
    (item) => countryFilter === "ALL" || item.country === countryFilter
  );

  const handleExport = () => {
    if (!historyQuery.data) return;
    downloadCsv(
      `aurora-econ-${historyQuery.data.indicatorCode}.csv`,
      ["ReferenceDate", "Indicator", "Value", "Unit", "Frequency", "Provider"],
      historyQuery.data.points.map((p) => [
        p.referenceDate,
        historyQuery.data.indicatorCode,
        p.value,
        historyQuery.data.unit,
        historyQuery.data.frequency,
        historyQuery.data.provider,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.economics.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.economics.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          {["ALL", "BR", "US", "EU"].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCountryFilter(c)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                countryFilter === c
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              {c === "ALL" ? t.economics.allCountries : c}
            </button>
          ))}
        </div>
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : listQuery.isLoading ? (
        <LoadingCard />
      ) : listQuery.error ? (
        <ErrorCard message={(listQuery.error as Error).message} onRetry={() => listQuery.refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((ind) => {
              const name = ind.names[language] ?? ind.names["en-US"] ?? ind.code;
              const canonicalId = `ECON:${ind.country}:${ind.code}`;
              const isSelected = selectedCode === ind.code;
              const display = formatIndicatorDisplay(ind.value, ind.unit, ind.code, language);
              return (
                <div
                  key={ind.code}
                  className={`rounded-2xl border p-4 transition-colors cursor-pointer ${
                    isSelected
                      ? "border-primary bg-primary/10"
                      : "border-border/60 bg-card/70 hover:border-primary/40"
                  }`}
                  onClick={() => setSelectedCode(ind.code)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-semibold text-primary">
                        {ind.country} · {localizeFrequency(ind.frequency, language)} · {ind.provider}
                      </span>
                      <h3 className="mt-0.5 text-sm font-semibold text-foreground">{name}</h3>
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
                            route: "/economics",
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
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Ref: {ind.referenceDate} · {ind.attribution}
                  </p>
                </div>
              );
            })}
          </div>

          {filtered.length === 0 && (
            <EmptyCard
              message={
                isPt
                  ? "Nenhum indicador disponível para o filtro atual."
                  : "No economic indicators available for the current filter."
              }
            />
          )}

          {historyQuery.data && historyQuery.data.points.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-foreground">
                  {t.economics.historyTitle}:{" "}
                  {historyQuery.data.names[language] ?? historyQuery.data.indicatorCode}
                </h2>
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-accent"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.exportCsv}
                </button>
              </div>
              <FinancialSeriesChart
                title={historyQuery.data.names[language] ?? historyQuery.data.indicatorCode}
                points={historyQuery.data.points.map((p) => ({
                  time: p.referenceDate,
                  value: Number(p.value),
                }))}
                unit={`${localizeIndicatorUnit(historyQuery.data.unit, language)} · ${localizeFrequency(historyQuery.data.frequency, language)}`}
              />
              <ProvenanceBar
                provider={historyQuery.data.provider}
                attribution={historyQuery.data.attribution}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
