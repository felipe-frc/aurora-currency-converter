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

export default function CommoditiesPage() {
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();
  const [selectedCode, setSelectedCode] = useState("ICBR_TOTAL");
  const [nowMs] = useState(() => Date.now());

  const toDate = new Date(nowMs).toISOString().slice(0, 10);
  const fromDate = new Date(nowMs - 365 * 3 * 86400_000).toISOString().slice(0, 10);

  const listQuery = useQuery({
    queryKey: ["commodities", "latest"],
    queryFn: ({ signal }) => platformApi.getCommodities(signal),
    enabled: backendEnabled,
  });

  const historyQuery = useQuery({
    queryKey: ["commodities", "history", selectedCode, fromDate, toDate],
    queryFn: ({ signal }) => platformApi.getCommodityHistory(selectedCode, fromDate, toDate, 1, 150, signal),
    enabled: backendEnabled && Boolean(selectedCode),
  });

  const handleExport = () => {
    if (!historyQuery.data) return;
    downloadCsv(
      `aurora-commodity-${historyQuery.data.code}.csv`,
      ["ReferenceDate", "Code", "Value", "Unit", "Currency", "PriceType", "Provider"],
      historyQuery.data.points.map((p) => [
        p.referenceDate,
        historyQuery.data.code,
        p.value,
        historyQuery.data.unit,
        historyQuery.data.currency,
        historyQuery.data.priceType,
        historyQuery.data.provider,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.commodities.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.commodities.subtitle}</p>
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
            {(listQuery.data ?? []).map((item) => {
              const name = item.names[language] ?? item.names["en-US"] ?? item.code;
              return (
                <div
                  key={item.code}
                  onClick={() => setSelectedCode(item.code)}
                  className={`cursor-pointer rounded-2xl border p-4 transition-colors ${
                    selectedCode === item.code
                      ? "border-primary bg-primary/10"
                      : "border-border/60 bg-card/70 hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-semibold text-primary">
                      {item.category} · {item.priceType}
                    </span>
                    <div onClick={(e) => e.stopPropagation()}>
                      <FavoriteToggleButton
                        active={isFavorite(item.canonicalId)}
                        label={`Favorite ${name}`}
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
                    {new Intl.NumberFormat(language === "pt-BR" ? "pt-BR" : "en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    }).format(Number(item.value))}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      {item.currency === "INDEX" ? "pts" : item.currency}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {item.unit} · Ref: {item.referenceDate}
                  </p>
                </div>
              );
            })}
          </div>

          {listQuery.data?.length === 0 && (
            <EmptyCard message="Nenhuma observação de commodities disponível no momento." />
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
                unit={`${historyQuery.data.unit} (${historyQuery.data.currency}) · ${historyQuery.data.priceType}`}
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
