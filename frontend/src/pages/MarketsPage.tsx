import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Search } from "lucide-react";
import { Link, useRoute } from "wouter";
import {
  BackendUnavailableBanner,
  ErrorCard,
  FavoriteToggleButton,
  LoadingCard,
  ProvenanceBar,
  ProviderUnavailableCard,
} from "@/components/portal/StateCards";
import {
  TradingViewAdvancedChart,
  TradingViewMarketOverview,
} from "@/components/widgets/TradingViewWidgets";
import { useLanguage } from "@/contexts/useLanguage";
import { usePortalFavorites } from "@/hooks/usePortalFavorites";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";

const MARKET_TABS = [
  { slug: "br-equities" as const, key: "brEquities" as const, defaultSymbol: "BMFBOVESPA:PETR4" },
  { slug: "global-equities" as const, key: "globalEquities" as const, defaultSymbol: "NASDAQ:AAPL" },
  { slug: "indices" as const, key: "indices" as const, defaultSymbol: "BMFBOVESPA:IBOV" },
  { slug: "crypto" as const, key: "crypto" as const, defaultSymbol: "BINANCE:BTCUSDT" },
];

const US_SYMBOLS = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "JPM", "TSLA", "V", "BRK-B"];

export default function MarketsPage() {
  const [, params] = useRoute("/markets/:category");
  const rawCat = params?.category || "br-equities";
  const category = (MARKET_TABS.some((m) => m.slug === rawCat) ? rawCat : "br-equities") as
    | "br-equities"
    | "global-equities"
    | "indices"
    | "crypto";

  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();

  const [secSymbol, setSecSymbol] = useState("AAPL");
  const [cvmQuery, setCvmQuery] = useState("PETROBRAS");

  const activeTab = MARKET_TABS.find((m) => m.slug === category) ?? MARKET_TABS[0];

  const query = useQuery({
    queryKey: ["markets", category],
    queryFn: ({ signal }) => platformApi.getMarketCategory(category, signal),
    enabled: backendEnabled,
  });

  const secQuery = useQuery({
    queryKey: ["fundamentals", "us", secSymbol],
    queryFn: ({ signal }) => platformApi.getUsFundamentals(secSymbol, signal),
    enabled: backendEnabled && category === "global-equities",
  });

  const cvmQueryRes = useQuery({
    queryKey: ["fundamentals", "br", cvmQuery],
    queryFn: ({ signal }) => platformApi.searchBrCompanies(cvmQuery, 15, signal),
    enabled: backendEnabled && category === "br-equities",
  });

  const formatCompact = (val: number, unit: string) =>
    unit === "USD/share"
      ? new Intl.NumberFormat(isPt ? "pt-BR" : "en-US", { style: "currency", currency: "USD" }).format(val)
      : new Intl.NumberFormat(isPt ? "pt-BR" : "en-US", {
          style: "currency",
          currency: "USD",
          notation: "compact",
          maximumFractionDigits: 2,
        }).format(val);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.markets.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.markets.subtitle}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {MARKET_TABS.map((item) => (
          <Link
            key={item.slug}
            href={`/markets/${item.slug}`}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              category === item.slug
                ? "bg-primary text-primary-foreground"
                : "border border-border/60 bg-card/70 text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.nav[item.key]}
          </Link>
        ))}
      </div>

      {/* Authorized public market visualization via TradingView Official Widgets */}
      <div className="grid gap-6 lg:grid-cols-2">
        <TradingViewMarketOverview category={category} />
        <TradingViewAdvancedChart symbol={activeTab.defaultSymbol} height={440} />
      </div>

      {/* Backend-powered official fundamentals / live crypto feed */}
      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : (
        <div className="space-y-6">
          {/* CVM Dados Abertos (Brazil listed companies) */}
          {category === "br-equities" && (
            <section className="space-y-4 rounded-2xl border border-border/60 bg-card/70 p-5 backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-foreground">
                    {isPt ? "Companhias Abertas — CVM (Dados Abertos)" : "Brazilian Listed Companies — CVM Open Data"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {isPt
                      ? "Cadastro oficial de emissores ativos na CVM com acesso direto às demonstrações DFP/ITR."
                      : "Official CVM active issuer registry with direct links to DFP/ITR filings."}
                  </p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="search"
                    value={cvmQuery}
                    onChange={(e) => setCvmQuery(e.target.value)}
                    placeholder={isPt ? "Filtrar razão social, setor ou CNPJ..." : "Filter company, sector, or CNPJ..."}
                    className="rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
              </div>

              {cvmQueryRes.isLoading ? (
                <LoadingCard />
              ) : cvmQueryRes.error ? (
                <ErrorCard message={(cvmQueryRes.error as Error).message} onRetry={() => cvmQueryRes.refetch()} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border/60 text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">CVM</th>
                        <th className="py-2 pr-3">{isPt ? "Razão Social" : "Legal Name"}</th>
                        <th className="py-2 pr-3">CNPJ</th>
                        <th className="py-2 pr-3">{isPt ? "Setor" : "Sector"}</th>
                        <th className="py-2">DFP/ITR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {(cvmQueryRes.data ?? []).map((c) => (
                        <tr key={c.cvmCode}>
                          <td className="py-2 pr-3 font-mono">{c.cvmCode}</td>
                          <td className="py-2 pr-3 font-semibold text-foreground">{c.legalName}</td>
                          <td className="py-2 pr-3 font-mono text-muted-foreground">{c.cnpj}</td>
                          <td className="py-2 pr-3 text-muted-foreground">{c.sector}</td>
                          <td className="py-2">
                            <a
                              href={c.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              CVM <ExternalLink className="h-3 w-3" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* SEC EDGAR Company Facts XBRL (US equities fundamentals) */}
          {category === "global-equities" && (
            <section className="space-y-4 rounded-2xl border border-border/60 bg-card/70 p-5 backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-foreground">
                    {isPt ? "Fundamentos Oficiais EUA — SEC EDGAR (XBRL)" : "US Official Fundamentals — SEC EDGAR (XBRL)"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {isPt
                      ? "Dados contábeis reais (10-K/10-Q) diretamente da SEC, sem múltiplos dependentes de preço não licenciado."
                      : "Real accounting filings (10-K/10-Q) directly from SEC EDGAR, without unlicensed price-dependent ratios."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {US_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => setSecSymbol(sym)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        secSymbol === sym
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              {secQuery.isLoading ? (
                <LoadingCard />
              ) : secQuery.error ? (
                <ErrorCard message={(secQuery.error as Error).message} onRetry={() => secQuery.refetch()} />
              ) : secQuery.data ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-foreground">
                      {secQuery.data.entityName} (CIK {secQuery.data.cik})
                    </span>
                    <a
                      href={secQuery.data.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      SEC EDGAR Filings <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {secQuery.data.metrics.map((m) => (
                      <div key={m.tag} className="rounded-xl border border-border/60 bg-background/60 p-3.5">
                        <p className="text-[11px] text-muted-foreground">
                          {isPt ? m.labelPtBr : m.labelEnUs} ({m.form} · {m.fiscalPeriod})
                        </p>
                        <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                          {formatCompact(m.value, m.unit)}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">Ref: {m.endDate}</p>
                      </div>
                    ))}
                  </div>
                  <ProvenanceBar
                    provider={secQuery.data.provider}
                    timestamp={secQuery.data.fetchedAtUtc}
                    attribution={secQuery.data.attribution}
                  />
                </div>
              ) : null}
            </section>
          )}

          {/* Live REST market snapshots when provider is enabled (e.g. CoinGecko Demo) */}
          {query.isLoading ? (
            <LoadingCard />
          ) : query.error ? (
            <ErrorCard message={(query.error as Error).message} onRetry={() => query.refetch()} />
          ) : query.data && !query.data.isAvailable ? (
            <ProviderUnavailableCard
              reason={query.data.unavailabilityReason}
              provider={query.data.provider}
            />
          ) : query.data ? (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card/70 backdrop-blur-md">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border/60 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">{isPt ? "Ativo" : "Asset"}</th>
                      <th className="px-4 py-3">{isPt ? "Preço" : "Price"}</th>
                      <th className="px-4 py-3">24h %</th>
                      <th className="px-4 py-3">Volume</th>
                      <th className="px-4 py-3">Market Cap</th>
                      <th className="px-4 py-3">{isPt ? "Favorito" : "Favorite"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {query.data.items.map((asset) => (
                      <tr key={asset.canonicalId} className="hover:bg-accent/30">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-foreground">{asset.symbol}</p>
                          <p className="text-[11px] text-muted-foreground">{asset.name}</p>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {asset.price} {asset.tradingCurrency}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {asset.changePercent ? `${asset.changePercent}%` : "—"}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">{asset.volume ?? "—"}</td>
                        <td className="px-4 py-3 font-mono tabular-nums">{asset.marketCap ?? "—"}</td>
                        <td className="px-4 py-3">
                          <FavoriteToggleButton
                            active={isFavorite(asset.canonicalId)}
                            label={`Favorite ${asset.symbol}`}
                            onClick={() =>
                              toggleFavorite({
                                canonicalId: asset.canonicalId,
                                symbol: asset.symbol,
                                name: asset.name,
                                assetClass: asset.assetClass,
                                route: `/markets/${category}`,
                              })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {query.data.provider && (
                <ProvenanceBar
                  provider={query.data.provider.displayName}
                  attribution={query.data.provider.attributionText}
                />
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
