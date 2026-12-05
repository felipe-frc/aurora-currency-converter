import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Calculator, Calendar, Flame, Globe2, ShieldCheck, TrendingUp } from "lucide-react";
import { Link } from "wouter";
import Home from "@/pages/Home";
import {
  BackendUnavailableBanner,
  EmptyCard,
  LoadingCard,
  ProvenanceBar,
} from "@/components/portal/StateCards";
import { TradingViewTickerTape } from "@/components/widgets/TradingViewWidgets";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import {
  formatCommodityDisplay,
  formatIndicatorDisplay,
  formatNumber,
  localizeCategory,
  localizeFrequency,
  localizePriceType,
} from "@/utils/financialFormatters";

export default function OverviewPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();

  const today = new Date();
  const fromIso = today.toISOString().slice(0, 10);
  const toIso = new Date(today.getTime() + 45 * 86400_000).toISOString().slice(0, 10);

  const ratesQuery = useQuery({
    queryKey: ["overview", "fx-latest"],
    queryFn: ({ signal }) => platformApi.getLatestRates("USD", ["BRL", "EUR", "GBP", "JPY", "CHF", "CAD"], signal),
    enabled: backendEnabled,
  });

  const econQuery = useQuery({
    queryKey: ["overview", "economics"],
    queryFn: ({ signal }) => platformApi.getEconomicIndicators(signal),
    enabled: backendEnabled,
  });

  const commoditiesQuery = useQuery({
    queryKey: ["overview", "commodities"],
    queryFn: ({ signal }) => platformApi.getCommodities(signal),
    enabled: backendEnabled,
  });

  const calendarQuery = useQuery({
    queryKey: ["overview", "calendar", fromIso, toIso],
    queryFn: ({ signal }) => platformApi.getCalendarEvents(fromIso, toIso, undefined, undefined, 1, 6, signal),
    enabled: backendEnabled,
  });

  // Prioritize flagship indicators in overview
  const featuredIndicatorOrder = [
    "BR_SELIC_TARGET",
    "BR_IPCA_12M",
    "US_BIS_POLICY_RATE",
    "EU_ECB_DFR_RATE",
    "US_BEA_GDP_NOMINAL",
    "US_BEA_GDP_REAL",
    "US_BLS_UNEMPLOYMENT",
    "EU_EUROSTAT_HICP_YOY",
  ];
  const overviewIndicators = (() => {
    const all = econQuery.data ?? [];
    const byCode = new Map(all.map((i) => [i.code, i]));
    const picked = featuredIndicatorOrder
      .map((code) => byCode.get(code))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    if (picked.length >= 8) return picked.slice(0, 8);
    const rest = all.filter((i) => !picked.some((p) => p.code === i.code));
    return [...picked, ...rest].slice(0, 8);
  })();

  const featuredCommodityOrder = [
    "EIA_BRENT_SPOT",
    "EIA_WTI_SPOT",
    "EIA_HENRY_HUB_GAS",
    "WB_GOLD",
    "ICBR_TOTAL",
    "ICBR_AGRO",
  ];
  const overviewCommodities = (() => {
    const all = commoditiesQuery.data ?? [];
    const byCode = new Map(all.map((c) => [c.code, c]));
    const picked = featuredCommodityOrder
      .map((code) => byCode.get(code))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const rest = all.filter((c) => !picked.some((p) => p.code === c.code));
    return [...picked, ...rest].slice(0, 6);
  })();

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {t.overview.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.overview.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/fx"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow hover:opacity-90"
          >
            <TrendingUp className="h-3.5 w-3.5" />
            {isPt ? "Conversor Completo" : "Full Converter"}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/calculators"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 bg-card/70 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
          >
            <Calculator className="h-3.5 w-3.5" />
            {t.nav.calculators}
          </Link>
          <Link
            href="/sources"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 bg-card/70 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {isPt ? "Fontes & Metodologia" : "Sources & Methodology"}
          </Link>
        </div>
      </section>

      <TradingViewTickerTape />

      {!backendEnabled && (
        <div className="space-y-6">
          <BackendUnavailableBanner />
          <section aria-label={t.overview.quickActions}>
            <Home />
          </section>
        </div>
      )}

      {backendEnabled && (
        <>
          {/* FX Rates */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">{t.overview.fxSection}</h2>
              <Link href="/fx" className="text-xs font-medium text-primary hover:underline">
                {t.nav.fx} →
              </Link>
            </div>
            <div className="min-h-[124px]">
            {ratesQuery.isLoading ? (
              <LoadingCard />
            ) : ratesQuery.data ? (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  {Object.entries(ratesQuery.data.rates).map(([quote, rate]) => (
                    <div
                      key={quote}
                      className="rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur-md"
                    >
                      <p className="text-xs font-medium text-muted-foreground">
                        {ratesQuery.data.base}/{quote}
                      </p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                        {formatNumber(rate, language, 4, 4)}
                      </p>
                    </div>
                  ))}
                </div>
                <ProvenanceBar
                  provider={ratesQuery.data.provider}
                  timestamp={ratesQuery.data.quoteTimestamp}
                  isStale={ratesQuery.data.isStale}
                />
              </div>
            ) : (
              <EmptyCard message={isPt ? "Cotações cambiais indisponíveis no momento." : "FX rates currently unavailable."} />
            )}
            </div>
          </section>

          {/* Macro Indicators */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                <Globe2 className="h-4 w-4 text-primary" />
                {t.overview.econSection}
              </h2>
              <Link href="/economics" className="text-xs font-medium text-primary hover:underline">
                {t.nav.economics} →
              </Link>
            </div>
            <div className="min-h-[264px]">
            {econQuery.isLoading ? (
              <LoadingCard />
            ) : overviewIndicators.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {overviewIndicators.map((ind) => {
                  const display = formatIndicatorDisplay(ind.value, ind.unit, ind.code, language);
                  return (
                    <div
                      key={ind.code}
                      className="rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur-md"
                    >
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="font-semibold">{ind.country}</span>
                        <span>{ind.referenceDate}</span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-foreground line-clamp-1">
                        {ind.names[language] ?? ind.names["en-US"] ?? ind.code}
                      </p>
                      <p className="mt-2 text-xl font-bold tabular-nums text-foreground">
                        {display.formattedValue}{" "}
                        {display.formattedUnit && (
                          <span className="text-xs font-normal text-muted-foreground">{display.formattedUnit}</span>
                        )}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground truncate">{ind.provider}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyCard message={isPt ? "Indicadores macroeconômicos aguardando ingestão inicial." : "Macro indicators awaiting initial ingestion."} />
            )}
            </div>
          </section>

          {/* Commodities + Calendar */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                  <Flame className="h-4 w-4 text-primary" />
                  {t.overview.commoditiesSection}
                </h2>
                <Link href="/commodities" className="text-xs font-medium text-primary hover:underline">
                  {t.nav.commodities} →
                </Link>
              </div>
              <div className="min-h-[404px]">
              {commoditiesQuery.isLoading ? (
                <LoadingCard />
              ) : overviewCommodities.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {overviewCommodities.map((c) => {
                    const display = formatCommodityDisplay(c.value, c.unit, c.currency, language);
                    return (
                      <div
                        key={c.code}
                        className="rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur-md"
                      >
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {localizeCategory(c.category, language)} · {localizePriceType(c.priceType, language)} (
                          {localizeFrequency(c.frequency, language)})
                        </p>
                        <p className="mt-1 text-xs font-semibold text-foreground">
                          {c.names[language] ?? c.names["en-US"] ?? c.code}
                        </p>
                        <p className="mt-2 text-lg font-bold tabular-nums text-foreground">
                          {display.formattedValue}{" "}
                          <span className="text-xs font-normal text-muted-foreground">{display.unitBadge}</span>
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {c.referenceDate} · {c.provider}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyCard message={isPt ? "Séries oficiais de commodities aguardando ingestão." : "Commodity series awaiting ingestion."} />
              )}
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                  <Calendar className="h-4 w-4 text-primary" />
                  {t.overview.calendarSection}
                </h2>
                <Link href="/calendar" className="text-xs font-medium text-primary hover:underline">
                  {t.nav.calendar} →
                </Link>
              </div>
              <div className="min-h-[404px]">
              {calendarQuery.isLoading ? (
                <LoadingCard />
              ) : calendarQuery.data && calendarQuery.data.items.length > 0 ? (
                <div className="divide-y divide-border/50 rounded-2xl border border-border/60 bg-card/70 backdrop-blur-md">
                  {calendarQuery.data.items.slice(0, 6).map((ev) => (
                    <div key={ev.id} className="flex items-start justify-between gap-3 p-3.5 text-xs">
                      <div>
                        <p className="font-semibold text-foreground">{ev.title}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {ev.country} · {localizeCategory(ev.category, language)} · {ev.sourceName}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md bg-background/70 px-2 py-1 font-mono text-[11px] text-muted-foreground">
                        {new Date(ev.scheduledAtUtc).toLocaleDateString(isPt ? "pt-BR" : "en-US")}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyCard message={t.calendar.noEvents} />
              )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
