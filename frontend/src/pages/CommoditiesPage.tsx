import { FinancialSeriesChart } from "@/components/charts/FinancialSeriesChart";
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
import { downloadCsv } from "@/utils/csvExport";
import {
  formatCommodityDisplay,
  formatUtcDate,
  localizeCategory,
  localizeCommodityUnit,
  localizeFrequency,
  localizePriceType,
} from "@/utils/financialFormatters";
import { useQuery } from "@tanstack/react-query";
import { Download, Flame, Gem, Info, Layers, LayoutGrid, Layers as PageIcon, Wheat } from "lucide-react";
import { useState } from "react";

const COMMODITY_CATEGORIES = ["ALL", "Energy", "Metals", "Agriculture", "Composite"] as const;

const CATEGORY_ICONS = {
  ALL: LayoutGrid,
  Energy: Flame,
  Metals: Gem,
  Agriculture: Wheat,
  Composite: Layers,
} as const;

export default function CommoditiesPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();
  const initialCode = new URLSearchParams(window.location.search).get("code");
  const [categoryFilter, setCategoryFilter] = useState<(typeof COMMODITY_CATEGORIES)[number]>("ALL");
  const [selectedCode, setSelectedCode] = useState(initialCode || "EIA_BRENT_SPOT");
  const [nowMs] = useState(() => Date.now());

  const toDate = new Date(nowMs).toISOString().slice(0, 10);
  const fromDate = new Date(nowMs - 365 * 3 * 86400_000).toISOString().slice(0, 10);

  const listQuery = useQuery({
    queryKey: ["commodities", "latest"],
    queryFn: ({ signal }) => platformApi.getCommodities(signal),
    enabled: backendEnabled,
  });

  const filtered = (listQuery.data ?? []).filter(
    (item) => categoryFilter === "ALL" || item.category === categoryFilter
  );

  const activeCode = (listQuery.data ?? []).some((c) => c.code === selectedCode)
    ? selectedCode
    : (filtered[0]?.code ?? listQuery.data?.[0]?.code ?? "ICBR_TOTAL");

  const historyQuery = useQuery({
    queryKey: ["commodities", "history", activeCode, fromDate, toDate],
    queryFn: ({ signal }) => platformApi.getAllCommodityHistory(activeCode, fromDate, toDate, signal),
    enabled: backendEnabled && Boolean(activeCode),
  });

  // Never show stale chart data from a previously selected commodity
  const activeHistory =
    historyQuery.data?.code === activeCode ? historyQuery.data : undefined;

  const selectedObservation = listQuery.data?.find(item => item.code === activeCode);
  const selectedDisplay = selectedObservation ? formatCommodityDisplay(selectedObservation.value, selectedObservation.unit, selectedObservation.currency, language) : undefined;

  const handleExport = () => {
    if (!activeHistory) return;
    downloadCsv(
      `meridian-commodity-${activeHistory.code}.csv`,
      ["ReferenceDate", "Code", "Value", "Unit", "Currency", "PriceType", "Frequency", "Provider"],
      activeHistory.points.map((p) => [
        p.referenceDate,
        activeHistory.code,
        p.value,
        activeHistory.unit,
        activeHistory.currency,
        activeHistory.priceType,
        activeHistory.frequency,
        activeHistory.provider,
      ])
    );
  };

  return (
    <div className="intelligence-page page-commodities">
      <PageHeader title={t.commodities.title} description={t.commodities.subtitle} eyebrow={isPt ? "Recursos & mercados" : "Resources & markets"} icon={PageIcon}><div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={isPt ? "Categorias de commodities" : "Commodity categories"}>
        {COMMODITY_CATEGORIES.map((cat) => {
          const Icon = CATEGORY_ICONS[cat];
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={categoryFilter === cat}
              onClick={() => setCategoryFilter(cat)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${categoryFilter === cat
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cat === "ALL" ? (isPt ? "Todas" : "All") : localizeCategory(cat, language)}</span>
            </button>
          );
        })}
      </div></PageHeader>

      <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span>{t.commodities.monthlyNote}</span>
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : listQuery.isLoading ? (
        <LoadingCard label={isPt ? "Carregando cotações de commodities…" : "Loading commodity observations…"} />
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
                  {activeHistory.names[language] ?? activeHistory.code}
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
              {selectedObservation && selectedDisplay && <div className="research-reading"><div><span>{isPt ? "Última observação disponível" : "Latest available observation"}</span><strong>{selectedDisplay.formattedValue} <small>{selectedDisplay.unitBadge}</small></strong></div><p>{formatUtcDate(selectedObservation.referenceDate, language, "medium")} · {localizeFrequency(selectedObservation.frequency, language)}</p></div>}
              <FinancialSeriesChart
                solid
                title={activeHistory.names[language] ?? activeHistory.code}
                seriesLabel={localizePriceType(activeHistory.priceType, language)}
                points={activeHistory.points.map((p) => ({
                  time: p.referenceDate,
                  value: Number(p.value),
                }))}
                unit={`${localizeCommodityUnit(activeHistory.unit, language)} · ${localizePriceType(activeHistory.priceType, language)} (${localizeFrequency(activeHistory.frequency, language)})`}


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
                  ? "Sem observações históricas disponíveis para esta commodity no período."
                  : "No historical observations available for this commodity in the selected window."
              }
            />
          ) : null}
        </section><aside className="research-library"><div className="indicator-library-list">
          {filtered.map((item) => {
            const name = item.names[language] ?? item.names["en-US"] ?? item.code;
            const display = formatCommodityDisplay(item.value, item.unit, item.currency, language);
            const CatIcon = CATEGORY_ICONS[item.category as keyof typeof CATEGORY_ICONS] ?? Layers;
            const isSelected = activeCode === item.code;
            return (
              <div
                key={item.code}
                role="button"
                tabIndex={0}
                aria-label={name}
                aria-pressed={isSelected}
                onClick={() => setSelectedCode(item.code)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedCode(item.code);
                  }
                }}
                className="indicator-row"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <CatIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{localizeCategory(item.category, language)}</span>
                  </span>
                  <div onClick={(e) => e.stopPropagation()}>
                    <FavoriteToggleButton
                      active={isFavorite(item.canonicalId)}
                      label={isPt ? `Favoritar ${name}` : `Favorite ${name}`}
                      onClick={() =>
                        toggleFavorite({
                          canonicalId: item.canonicalId,
                          symbol: item.code,
                          name,
                          assetClass: "Commodity",
                          route: `/commodities?code=${encodeURIComponent(item.code)}`,
                        })
                      }
                    />
                  </div>
                </div>
                <h3 className="mt-1 text-sm font-semibold text-foreground">{name}</h3>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-md border border-border bg-background px-1.5 py-0.5 font-medium text-foreground">
                    {localizePriceType(item.priceType, language)}
                  </span>
                  <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-muted-foreground">
                    {localizeFrequency(item.frequency, language)}
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-foreground">
                  {display.formattedValue}{" "}
                  <span className="text-xs font-normal text-muted-foreground">{display.unitBadge}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {display.unitNote} · Ref: {formatUtcDate(item.referenceDate, language, "medium")}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground truncate">{item.provider}</p>
              </div>
            );
          })}
        </div>
            {filtered.length === 0 && (
              <EmptyCard
                message={
                  isPt
                    ? "Nenhuma observação de commodities disponível para esta categoria."
                    : "No commodity observations available for this category."
                }
              />
            )}</aside></div>
      )}
    </div>
  );
}
