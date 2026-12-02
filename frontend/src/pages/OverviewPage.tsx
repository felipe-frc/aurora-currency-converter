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
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";

export default function OverviewPage() {
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();

  const today = new Date();
  const fromIso = today.toISOString().slice(0, 10);
  const toIso = new Date(today.getTime() + 30 * 86400_000).toISOString().slice(0, 10);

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

  const providersQuery = useQuery({
    queryKey: ["overview", "providers"],
    queryFn: ({ signal }) => platformApi.getProviders(signal),
    enabled: backendEnabled,
  });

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
            {t.nav.fx}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/calculators"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 bg-card/70 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
          >
            <Calculator className="h-3.5 w-3.5" />
            {t.nav.calculators}
          </Link>
        </div>
      </section>

      {!backendEnabled && <BackendUnavailableBanner />}

      {/* Quick-access authoritative currency converter (preserves Vercel compatibility & immediate access) */}
      <section aria-label={t.overview.quickActions}>
        <Home />
      </section>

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
                        {Number(rate).toFixed(4)}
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
              <EmptyCard message="Cotações cambiais indisponíveis no momento." />
            )}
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
            {econQuery.isLoading ? (
              <LoadingCard />
            ) : econQuery.data && econQuery.data.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {econQuery.data.slice(0, 8).map((ind) => (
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
                      {ind.value} <span className="text-xs font-normal text-muted-foreground">{ind.unit}</span>
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground truncate">{ind.provider}</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyCard message="Indicadores macroeconômicos aguardando ingestão inicial." />
            )}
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
              {commoditiesQuery.isLoading ? (
                <LoadingCard />
              ) : commoditiesQuery.data && commoditiesQuery.data.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {commoditiesQuery.data.map((c) => (
                    <div
                      key={c.code}
                      className="rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur-md"
                    >
                      <p className="text-[11px] font-medium text-muted-foreground">
                        {c.category} · {c.priceType} ({c.frequency})
                      </p>
                      <p className="mt-1 text-xs font-semibold text-foreground">
                        {c.names[language] ?? c.names["en-US"] ?? c.code}
                      </p>
                      <p className="mt-2 text-lg font-bold tabular-nums text-foreground">
                        {Number(c.value).toFixed(2)}{" "}
                        <span className="text-xs font-normal text-muted-foreground">{c.currency}</span>
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {c.referenceDate} · {c.provider}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyCard message="Séries oficiais de commodities aguardando ingestão." />
              )}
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
              {calendarQuery.isLoading ? (
                <LoadingCard />
              ) : calendarQuery.data && calendarQuery.data.items.length > 0 ? (
                <div className="divide-y divide-border/50 rounded-2xl border border-border/60 bg-card/70 backdrop-blur-md">
                  {calendarQuery.data.items.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="flex items-start justify-between gap-3 p-3.5 text-xs">
                      <div>
                        <p className="font-semibold text-foreground">{ev.title}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {ev.country} · {ev.category} · {ev.sourceName}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md bg-background/70 px-2 py-1 font-mono text-[11px] text-muted-foreground">
                        {new Date(ev.scheduledAtUtc).toLocaleDateString(
                          language === "pt-BR" ? "pt-BR" : "en-US"
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyCard message={t.calendar.noEvents} />
              )}
            </section>
          </div>

          {/* Governance Matrix */}
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {t.overview.marketsStatusSection}
            </h2>
            {providersQuery.data && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {providersQuery.data.map((p) => {
                  const active = p.operationalState === "Active";
                  return (
                    <div
                      key={p.slug}
                      className="rounded-2xl border border-border/60 bg-card/60 p-4 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{p.displayName}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            active
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {p.operationalState}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-muted-foreground">{p.licenseSummary}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
