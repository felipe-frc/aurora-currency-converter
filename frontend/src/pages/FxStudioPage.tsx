import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Info } from "lucide-react";
import Home from "@/pages/Home";
import { FinancialSeriesChart } from "@/components/charts/FinancialSeriesChart";
import {
  BackendUnavailableBanner,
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
  formatMoney,
  formatNumber,
  localizeFrequency,
  localizeResolutionMode,
} from "@/utils/financialFormatters";

const MAJOR_BASKET = ["BRL", "EUR", "GBP", "JPY", "CHF", "CAD"];

export default function FxStudioPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();

  const [base, setBase] = useState("USD");
  const [quote, setQuote] = useState("BRL");
  const [rangeDays, setRangeDays] = useState(90);
  const [batchAmount, setBatchAmount] = useState("1000");
  const [nowMs] = useState(() => Date.now());

  const toDate = new Date(nowMs).toISOString().slice(0, 10);
  const fromDate = new Date(nowMs - rangeDays * 86400_000).toISOString().slice(0, 10);

  const historyQuery = useQuery({
    queryKey: ["fx-history", base, quote, fromDate, toDate],
    queryFn: ({ signal }) => platformApi.getAllHistoricalRates(base, quote, fromDate, toDate, signal),
    enabled: backendEnabled && base !== quote,
  });

  const batchMutation = useMutation({
    mutationFn: () =>
      platformApi.convertBatch(
        MAJOR_BASKET.filter((c) => c !== base).map((target) => ({
          from: base,
          to: target,
          amount: batchAmount,
        }))
      ),
  });

  const pairCanonicalId = `FX:GLOBAL:${base}_${quote}`;

  const handleExportCsv = () => {
    if (!historyQuery.data) return;
    downloadCsv(
      `aurora-fx-${base}-${quote}-${fromDate}-to-${toDate}.csv`,
      ["ReferenceDate", "Base", "Quote", "Rate", "Granularity", "Provider"],
      historyQuery.data.points.map((p) => [
        p.referenceDate,
        historyQuery.data.base,
        historyQuery.data.quote,
        p.rate,
        historyQuery.data.granularity,
        historyQuery.data.provider,
      ])
    );
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.fx.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.fx.subtitle}</p>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
        <Info className="h-4 w-4 shrink-0 text-primary" />
        <span>
          {isPt
            ? "Taxas oficiais de referência (BCE/Frankfurter e BCB PTAX) publicadas em dias úteis bancários. Não incluem spread bancário, tarifas nem IOF de operações comerciais."
            : "Official reference exchange rates (ECB/Frankfurter and BCB PTAX) published on banking business days. Excludes bank spreads, fees, and transaction taxes."}
        </span>
      </div>

      {/* Preserved authoritative currency converter */}
      <Home />

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : (
        <div className="space-y-8">
          {/* Historical Chart & Period Controls */}
          <section className="space-y-4 rounded-2xl border border-border/60 bg-card/60 p-5 backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-foreground">{t.fx.historyTitle}</h2>
                <FavoriteToggleButton
                  active={isFavorite(pairCanonicalId)}
                  label={isPt ? `Favoritar ${base}/${quote}` : `Favorite ${base}/${quote}`}
                  onClick={() =>
                    toggleFavorite({
                      canonicalId: pairCanonicalId,
                      symbol: `${base}/${quote}`,
                      name: `${base} → ${quote}`,
                      assetClass: "FiatCurrency",
                      route: "/fx",
                    })
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={t.fx.baseLabel}
                  value={base}
                  onChange={(e) => setBase(e.target.value)}
                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium"
                >
                  {["USD", "EUR", "BRL", "GBP", "JPY", "CHF", "CAD"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <span className="text-xs text-muted-foreground">→</span>
                <select
                  aria-label={t.fx.quoteLabel}
                  value={quote}
                  onChange={(e) => setQuote(e.target.value)}
                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium"
                >
                  {["BRL", "USD", "EUR", "GBP", "JPY", "CHF", "CAD"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>

                {[30, 90, 365].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setRangeDays(days)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      rangeDays === days
                        ? "bg-primary text-primary-foreground"
                        : "border border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {days}D
                  </button>
                ))}

                {historyQuery.data && historyQuery.data.points.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t.exportCsv}
                  </button>
                )}
              </div>
            </div>

            {historyQuery.isLoading ? (
              <LoadingCard />
            ) : historyQuery.error ? (
              <ErrorCard message={(historyQuery.error as Error).message} onRetry={() => historyQuery.refetch()} />
            ) : historyQuery.data ? (
              <>
                <FinancialSeriesChart
                  title={`${historyQuery.data.base}/${historyQuery.data.quote} (${fromDate} → ${toDate})`}
                  points={historyQuery.data.points.map((p) => ({
                    time: p.referenceDate,
                    value: Number(p.rate),
                  }))}
                  unit={`${isPt ? "Granularidade" : "Granularity"}: ${localizeFrequency(historyQuery.data.granularity, language)}`}
                />
                <ProvenanceBar provider={historyQuery.data.provider} />
              </>
            ) : null}
          </section>

          {/* Simultaneous Multi-Currency Batch Conversion */}
          <section className="space-y-4 rounded-2xl border border-border/60 bg-card/60 p-5 backdrop-blur-md">
            <h2 className="text-lg font-semibold text-foreground">{t.fx.batchTitle}</h2>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground" htmlFor="batch-amount">
                  {t.fx.amountLabel} ({base})
                </label>
                <input
                  id="batch-amount"
                  type="number"
                  min="0.01"
                  step="any"
                  value={batchAmount}
                  onChange={(e) => setBatchAmount(e.target.value)}
                  className="w-40 rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => batchMutation.mutate()}
                disabled={batchMutation.isPending}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {t.fx.convertBatchBtn}
              </button>
            </div>

            {batchMutation.error && <ErrorCard message={(batchMutation.error as Error).message} />}

            {batchMutation.data && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border/60 text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">{isPt ? "Par" : "Pair"}</th>
                      <th className="py-2 pr-4">{isPt ? "Valor Convertido" : "Converted"}</th>
                      <th className="py-2 pr-4">{isPt ? "Taxa" : "Rate"}</th>
                      <th className="py-2 pr-4">{isPt ? "Modo" : "Mode"}</th>
                      <th className="py-2">{isPt ? "Provedor" : "Provider"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {batchMutation.data.items.map((item) => (
                      <tr key={`${item.from}-${item.to}`}>
                        <td className="py-2 pr-4 font-semibold">{item.from}/{item.to}</td>
                        <td className="py-2 pr-4 font-mono tabular-nums">
                          {formatMoney(item.convertedAmount, item.to, language)}
                        </td>
                        <td className="py-2 pr-4 font-mono tabular-nums">
                          {formatNumber(item.rate, language, 4, 6)}
                        </td>
                        <td className="py-2 pr-4">
                          {localizeResolutionMode(item.resolutionMode, language)}
                        </td>
                        <td className="py-2 text-muted-foreground">{item.provider}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
