import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Info } from "lucide-react";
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
  formatCommodityDisplay,
  localizeCategory,
  localizeCommodityUnit,
  localizeFrequency,
  localizePriceType,
} from "@/utils/financialFormatters";

const COMMODITY_CATEGORIES = ["ALL", "Energy", "Metals", "Agriculture", "Composite"] as const;

export default function CommoditiesPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();
  const [categoryFilter, setCategoryFilter] = useState<(typeof COMMODITY_CATEGORIES)[number]>("ALL");
  const [selectedCode, setSelectedCode] = useState("EIA_BRENT_SPOT");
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
    queryFn: ({ signal }) => platformApi.getCommodityHistory(activeCode, fromDate, toDate, 1, 200, signal),
    enabled: backendEnabled && Boolean(activeCode),
  });

  const handleExport = () => {
    if (!historyQuery.data) return;
    downloadCsv(
      `aurora-commodity-${historyQuery.data.code}.csv`,
      ["ReferenceDate", "Code", "Value", "Unit", "Currency", "PriceType", "Frequency", "Provider"],
      historyQuery.data.points.map((p) => [
        p.referenceDate,
        historyQuery.data.code,
        p.value,
        historyQuery.data.unit,
        historyQuery.data.currency,
        historyQuery.data.priceType,
        historyQuery.data.frequency,
        historyQuery.data.provider,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.commodities.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.commodities.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {COMMODITY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                categoryFilter === cat
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              {cat === "ALL" ? (isPt ? "Todas" : "All") : localizeCategory(cat, language)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
        <Info className="h-4 w-4 shrink-0 text-primary" />
        <span>{t.commodities.monthlyNote}</span>
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : listQuery.isLoading ? (
        <LoadingCard />
      ) : listQuery.error ? (
        <ErrorCard message={(listQuery.error as Error).message} onRetry={() => listQuery.refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {filtered.map((item) => {
              const name = item.names[language] ?? item.names["en-US"] ?? item.code;
              const display = formatCommodityDisplay(item.value, item.unit, item.currency, language);
              return (
                <div
                  key={item.code}
                  onClick={() => setSelectedCode(item.code)}
                  className={`cursor-pointer rounded-2xl border p-4 transition-colors ${
                    activeCode === item.code
                      ? "border-primary bg-primary/10"
                      : "border-border/60 bg-card/70 hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-semibold text-primary">
                      {localizeCategory(item.category, language)} · {localizePriceType(item.priceType, language)}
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
                            route: "/commodities",
                          })
                        }
                      />
                    </div>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-foreground">{name}</h3>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-foreground">
                    {display.formattedValue}{" "}
                    <span className="text-xs font-normal text-muted-foreground">{display.unitBadge}</span>
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {display.unitNote} · {localizeFrequency(item.frequency, language)} · Ref: {item.referenceDate}
                  </p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground truncate">{item.provider}</p>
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
          )}

          {historyQuery.data && historyQuery.data.points.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-foreground">
                  {historyQuery.data.names[language] ?? historyQuery.data.code}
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
                title={historyQuery.data.names[language] ?? historyQuery.data.code}
                points={historyQuery.data.points.map((p) => ({
                  time: p.referenceDate,
                  value: Number(p.value),
                }))}
                unit={`${localizeCommodityUnit(historyQuery.data.unit, language)} · ${localizePriceType(historyQuery.data.priceType, language)} (${localizeFrequency(historyQuery.data.frequency, language)})`}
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
