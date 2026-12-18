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
import {
  formatCompactCurrency,
  formatCryptoPrice,
  formatMoney,
  formatPercent,
  formatUtcDate,
} from "@/utils/financialFormatters";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpDown, ExternalLink, Info, ChartNoAxesCombined as PageIcon, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useRoute } from "wouter";

const MARKET_TABS = [
  { slug: "br-equities" as const, key: "brEquities" as const, defaultSymbol: "BMFBOVESPA:PETR4" },
  { slug: "global-equities" as const, key: "globalEquities" as const, defaultSymbol: "NASDAQ:AAPL" },
  { slug: "indices" as const, key: "indices" as const, defaultSymbol: "BMFBOVESPA:IBOV" },
  { slug: "crypto" as const, key: "crypto" as const, defaultSymbol: "BINANCE:BTCUSDT" },
];

const US_SYMBOLS: Readonly<Record<string, string>> = {
  AAPL: "NASDAQ:AAPL", MSFT: "NASDAQ:MSFT", NVDA: "NASDAQ:NVDA", AMZN: "NASDAQ:AMZN", GOOGL: "NASDAQ:GOOGL",
  META: "NASDAQ:META", JPM: "NYSE:JPM", TSLA: "NASDAQ:TSLA", V: "NYSE:V", "BRK-B": "NYSE:BRK.B",
};
const US_CIKS: Record<string, string> = {
  AAPL: "0000320193",
  MSFT: "0000789019",
  NVDA: "0001045810",
  AMZN: "0001018724",
  GOOGL: "0001652044",
  META: "0001326801",
  JPM: "0000019617",
  TSLA: "0001318605",
  V: "0001403161",
  "BRK-B": "0001067983",
};

type CryptoSortKey = "marketCap" | "price" | "changePercent" | "volume";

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

  const initialSymbol = new URLSearchParams(window.location.search).get("symbol");
  const [secSymbol, setSecSymbol] = useState("AAPL");
  const [cvmQuery, setCvmQuery] = useState("PETROBRAS");
  const [selectedCvmCode, setSelectedCvmCode] = useState("9512");
  const [cryptoFilter, setCryptoFilter] = useState("");
  const [cryptoSort, setCryptoSort] = useState<CryptoSortKey>("marketCap");
  const [cryptoSortAsc, setCryptoSortAsc] = useState(false);
  const [selectedCrypto, setSelectedCrypto] = useState<string | null>(initialSymbol || "BTC");
  const [cryptoDays, setCryptoDays] = useState<30 | 90 | 365>(30);
  const [nowMs] = useState(() => Date.now());

  const cryptoTo = new Date(nowMs).toISOString().slice(0, 10);
  const cryptoFrom = new Date(nowMs - cryptoDays * 86400_000).toISOString().slice(0, 10);

  const activeTab = MARKET_TABS.find((m) => m.slug === category) ?? MARKET_TABS[0];
  const chartSymbol = category === "br-equities" ? "BMFBOVESPA:IBOV" : category === "global-equities" ? US_SYMBOLS[secSymbol] : category === "crypto" && selectedCrypto ? `BINANCE:${selectedCrypto}USDT` : activeTab.defaultSymbol;

  const query = useQuery({
    queryKey: ["markets", category],
    queryFn: ({ signal }) => platformApi.getMarketCategory(category, signal),
    enabled: backendEnabled && category === "crypto",
  });

  const cryptoDetailQuery = useQuery({
    queryKey: ["markets", "crypto", "detail", selectedCrypto, cryptoFrom, cryptoTo],
    queryFn: ({ signal }) =>
      platformApi.getMarketAssetDetail("crypto", selectedCrypto!, cryptoFrom, cryptoTo, signal),
    enabled: backendEnabled && category === "crypto" && Boolean(selectedCrypto) && query.data?.isAvailable === true && query.data.provider?.allowsRedistribution === true,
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

  const cvmDetailQuery = useQuery({
    queryKey: ["fundamentals", "br", "detail", selectedCvmCode],
    queryFn: ({ signal }) => platformApi.getBrFundamentals(selectedCvmCode, signal),
    enabled: backendEnabled && category === "br-equities" && Boolean(selectedCvmCode),
  });

  const sortedCrypto = useMemo(() => {
    const items = query.data?.items ?? [];
    const q = cryptoFilter.trim().toLowerCase();
    const filtered = q
      ? items.filter(
        (a) =>
          a.symbol.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.canonicalId.toLowerCase().includes(q)
      )
      : items;

    return [...filtered].sort((a, b) => {
      const rawA = a[cryptoSort];
      const rawB = b[cryptoSort];
      const aMissing = rawA === null || rawA === undefined || rawA === "";
      const bMissing = rawB === null || rawB === undefined || rawB === "";
      if (aMissing && bMissing) return a.symbol.localeCompare(b.symbol);
      if (aMissing) return 1;
      if (bMissing) return -1;
      const av = Number(rawA);
      const bv = Number(rawB);
      return cryptoSortAsc ? av - bv : bv - av;
    });
  }, [query.data?.items, cryptoFilter, cryptoSort, cryptoSortAsc]);

  const toggleSort = (key: CryptoSortKey) => {
    if (cryptoSort === key) {
      setCryptoSortAsc((v) => !v);
    } else {
      setCryptoSort(key);
      setCryptoSortAsc(false);
    }
  };

  const formatSecMetric = (val: number, unit: string) =>
    unit === "USD/share"
      ? formatMoney(val, "USD", language)
      : formatCompactCurrency(val, "USD", language);

  return (
    <div className="intelligence-page page-markets">
      <PageHeader title={t.nav[activeTab.key]} description={t.markets.subtitle} eyebrow={t.markets.title} icon={PageIcon} />

      <div className="module-tabs">
        {MARKET_TABS.map((item) => (
          <Link
            key={item.slug}
            href={`/markets/${item.slug}`}
            aria-current={category === item.slug ? "page" : undefined}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${category === item.slug
                ? "bg-primary text-primary-foreground"
                : "border border-border/60 bg-card/70 text-muted-foreground hover:text-foreground"
              }`}
          >
            {t.nav[item.key]}
          </Link>
        ))}
      </div>

      {/* Authorized public market visualization via TradingView Official Widgets */}
      {category === "crypto" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/50 p-3.5 text-xs text-muted-foreground">
          <p>
            {isPt
              ? "Os widgets TradingView abaixo exibem pares spot da Binance em USDT (somente exibição, sem persistência). A tabela e os gráficos históricos programáticos utilizam preços de referência diários em USD da Coin Metrics Community API (CC BY-NC 4.0)."
              : "TradingView widgets below display Binance USDT pairs (display-only, no persistence). The programmatic table and historical charts use daily USD reference prices from Coin Metrics Community API (CC BY-NC 4.0)."}
          </p>
          {query.data?.isAvailable !== true && (
            <FavoriteToggleButton
              active={isFavorite("CRYPTO:GLOBAL:BTC")}
              onClick={() =>
                toggleFavorite({
                  canonicalId: "CRYPTO:GLOBAL:BTC",
                  symbol: "BTC",
                  name: "Bitcoin",
                  assetClass: "Cryptocurrency",
                  route: "/markets/crypto",
                })
              }
              label={isPt ? "Favoritar BTC" : "Favorite BTC"}
            />
          )}
        </div>
      )}
      <div className="market-workspace">
        <section className="market-chart-region">
          <h2 className="market-chart-caption">{category === "br-equities" ? isPt ? "Referência da bolsa · Ibovespa" : "Exchange reference · Ibovespa" : category === "global-equities" ? secSymbol : t.nav[activeTab.key]}
            {chartSymbol && <small>{chartSymbol}</small>}
          </h2>
          {chartSymbol ? <TradingViewAdvancedChart key={`${category}:${chartSymbol}`} symbol={chartSymbol} height={440} solid /> : <EmptyCard message={isPt ? "Símbolo de gráfico não verificado para esta empresa. Os dados regulatórios continuam disponíveis abaixo." : "No verified chart symbol for this company. Regulatory data remains available below."} />}
          {category === "br-equities" && <p className="market-methodology">{isPt ? "O cadastro CVM não fornece correspondência universal com tickers. Este gráfico representa a bolsa, e não a companhia selecionada nos dados contábeis." : "The CVM registry does not provide a universal ticker mapping. This chart represents the exchange, not the company selected in the filings below."}</p>}
        </section>
        <TradingViewMarketOverview category={category} />
      </div>

      {/* Accurate, non-misleading scope disclosure for TradingView-powered categories */}
      {category !== "crypto" && (
        <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>
            {category === "indices"
              ? isPt
                ? "Visualização pública via widgets oficiais TradingView. Ibovespa (B3), Nikkei 225, DAX 40 e CAC 40 representam índices oficiais; S&P 500, Nasdaq 100, Dow Jones e FTSE 100 utilizam referências indicativas CFD (FOREXCOM). Feeds REST programáticos de bolsa não são redistribuídos sem licença comercial — consulte "
                : "Public display via official TradingView widgets. Ibovespa (B3), Nikkei 225, DAX 40, and CAC 40 represent official indices; S&P 500, Nasdaq 100, Dow Jones, and FTSE 100 use indicative FOREXCOM CFD references. Programmatic exchange REST feeds require commercial licensing — see "
              : isPt
                ? "Cotações públicas exibidas pelos widgets oficiais TradingView (somente exibição, sem persistência nem exportação CSV) complementadas por demonstrações contábeis oficiais abaixo. Detalhes de licenciamento de feeds REST (brapi, Alpha Vantage) em "
                : "Public quotes displayed via official TradingView widgets (display-only, no persistence or CSV export) complemented by official accounting filings below. Programmatic REST feed licensing details (brapi, Alpha Vantage) on "}
            <Link href="/sources" className="font-semibold text-primary underline">
              {isPt ? "Fontes & Licenças" : "Sources & Licenses"}
            </Link>
            .
          </span>
        </div>
      )}

      {/* Backend-powered official fundamentals / live crypto feed */}
      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : (
        <div className="space-y-6">
          {/* CVM Dados Abertos (Brazil listed companies + official DFP/ITR fundamentals) */}
          {category === "br-equities" && (
            <section className="space-y-4 rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                    <FlagImage countryCode="BR" original decorative />
                    {isPt
                      ? "Companhias Abertas & Fundamentos Contábeis — CVM (DFP / ITR)"
                      : "Brazilian Listed Companies & Official Accounting Filings — CVM (DFP / ITR)"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {isPt
                      ? "Cadastro deduplicado de emissores ativos na CVM. Selecione uma empresa para consultar demonstrações DFP/ITR oficiais."
                      : "Deduplicated official CVM active issuer registry. Select a company to inspect official DFP/ITR financial statements."}
                  </p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="search"
                    value={cvmQuery}
                    onChange={(e) => setCvmQuery(e.target.value)}
                    placeholder={isPt ? "Filtrar razão social, setor ou CNPJ..." : "Filter company, sector, or CNPJ..."}
                    className="control-input pl-9"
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
                        <th className="py-2 pr-3">{isPt ? "Mercado" : "Market"}</th>
                        <th className="py-2">DFP/ITR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {(cvmQueryRes.data ?? []).map((c) => {
                        const isSelected = c.cvmCode === selectedCvmCode;
                        return (
                          <tr
                            key={`${c.cvmCode}-${c.cnpj}`}
                            onClick={() => setSelectedCvmCode(c.cvmCode)}
                            className={`cursor-pointer transition-colors ${isSelected ? "bg-primary/10" : "hover:bg-accent/30"
                              }`}
                          >
                            <td className="py-2 pr-3 font-mono">{c.cvmCode}</td>
                            <td className="py-2 pr-3 font-semibold text-foreground">{c.legalName}</td>
                            <td className="py-2 pr-3 font-mono text-muted-foreground">{c.cnpj}</td>
                            <td className="py-2 pr-3 text-muted-foreground">{c.sector}</td>
                            <td className="py-2 pr-3 text-muted-foreground">{c.tradingMarkets || "—"}</td>
                            <td className="py-2" onClick={(e) => e.stopPropagation()}>
                              <a
                                href={c.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-primary hover:underline"
                              >
                                RAD CVM <ExternalLink className="h-3 w-3" />
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Selected CVM Company Official DFP/ITR Fundamentals */}
              <div className="rounded-xl border border-border/60 bg-background/50 p-4 space-y-3">
                {cvmDetailQuery.isLoading ? (
                  <LoadingCard label={isPt ? "Carregando demonstrações DFP/ITR da CVM..." : "Loading CVM DFP/ITR filings..."} />
                ) : cvmDetailQuery.error ? (
                  <ErrorCard message={(cvmDetailQuery.error as Error).message} onRetry={() => cvmDetailQuery.refetch()} />
                ) : cvmDetailQuery.data ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <h3 className="font-bold text-foreground">
                          {cvmDetailQuery.data.legalName} · CVM {cvmDetailQuery.data.cvmCode} · CNPJ {cvmDetailQuery.data.cnpj}
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          {cvmDetailQuery.data.sector} · {cvmDetailQuery.data.registrationCategory} ·{" "}
                          {cvmDetailQuery.data.tradingMarkets}
                        </p>
                      </div>
                      <a
                        href={cvmDetailQuery.data.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        {isPt ? "Portal RAD CVM" : "CVM Official Filings"} <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {cvmDetailQuery.data.periods.length > 0 ? (
                      <>
                        {(() => {
                          const latest = cvmDetailQuery.data.periods[0];
                          return (
                            <div className="space-y-3">
                              <p className="text-[11px] font-medium text-primary">
                                {latest.documentType} ({latest.statementScope}) · Ref: {latest.referenceDate} ·{" "}
                                {isPt ? `Versão ${latest.version}` : `Version ${latest.version}`} ·{" "}
                                {isPt ? `Escala original: ${latest.originalScale} → BRL` : `Original scale: ${latest.originalScale} → BRL`}
                              </p>
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {[
                                  { label: isPt ? "Receita Líquida" : "Net Revenue", val: latest.revenue },
                                  { label: isPt ? "Resultado Operacional (EBIT)" : "Operating Income (EBIT)", val: latest.operatingIncome },
                                  { label: isPt ? "Lucro Líquido" : "Net Income", val: latest.netIncome },
                                  { label: isPt ? "Ativo Total" : "Total Assets", val: latest.totalAssets },
                                  { label: isPt ? "Passivo Exigível (2.01+2.02)" : "Total Liabilities (2.01+2.02)", val: latest.totalLiabilities },
                                  { label: isPt ? "Patrimônio Líquido (2.03)" : "Shareholders' Equity (2.03)", val: latest.shareholdersEquity },
                                ].map((m) => (
                                  <div key={m.label} className="rounded-xl border border-border/60 bg-card/70 p-3">
                                    <p className="text-[11px] text-muted-foreground">{m.label}</p>
                                    <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                                      {formatCompactCurrency(m.val, "BRL", language)}
                                    </p>
                                  </div>
                                ))}
                              </div>
                              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                                <span>
                                  {isPt ? "Margem Líquida:" : "Net Margin:"}{" "}
                                  <strong className="text-foreground">{formatPercent(latest.netMarginPercent, language, 2)}</strong>
                                </span>
                                <span>
                                  ROE:{" "}
                                  <strong className="text-foreground">{formatPercent(latest.roePercent, language, 2)}</strong>
                                </span>
                                <span>
                                  {isPt ? "Passivo / Ativo:" : "Liabilities / Assets:"}{" "}
                                  <strong className="text-foreground">{formatPercent(latest.debtToAssetsPercent, language, 2)}</strong>
                                </span>
                              </div>
                            </div>
                          );
                        })()}

                        {cvmDetailQuery.data.periods.length > 1 && (
                          <div className="overflow-x-auto pt-2">
                            <table className="w-full text-left text-[11px]">
                              <thead className="border-b border-border/60 text-muted-foreground">
                                <tr>
                                  <th className="py-1.5 pr-3">{isPt ? "Período" : "Period"}</th>
                                  <th className="py-1.5 pr-3">{isPt ? "Doc." : "Form"}</th>
                                  <th className="py-1.5 pr-3">{isPt ? "Receita" : "Revenue"}</th>
                                  <th className="py-1.5 pr-3">{isPt ? "Lucro Líq." : "Net Income"}</th>
                                  <th className="py-1.5 pr-3">{isPt ? "Ativo Total" : "Assets"}</th>
                                  <th className="py-1.5">{isPt ? "Patrimônio Líq." : "Equity"}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/40">
                                {cvmDetailQuery.data.periods.map((p) => (
                                  <tr key={`${p.documentType}-${p.referenceDate}`}>
                                    <td className="py-1.5 pr-3 font-mono">{p.referenceDate}</td>
                                    <td className="py-1.5 pr-3">{p.documentType} ({p.statementScope})</td>
                                    <td className="py-1.5 pr-3 font-mono tabular-nums">{formatCompactCurrency(p.revenue, "BRL", language)}</td>
                                    <td className="py-1.5 pr-3 font-mono tabular-nums">{formatCompactCurrency(p.netIncome, "BRL", language)}</td>
                                    <td className="py-1.5 pr-3 font-mono tabular-nums">{formatCompactCurrency(p.totalAssets, "BRL", language)}</td>
                                    <td className="py-1.5 font-mono tabular-nums">{formatCompactCurrency(p.shareholdersEquity, "BRL", language)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {isPt
                          ? "Nenhuma demonstração DFP/ITR encontrada nos arquivos recentes para este código CVM."
                          : "No recent DFP/ITR filings found in the CVM archives for this issuer."}
                      </p>
                    )}

                    <p className="text-[11px] text-muted-foreground">{cvmDetailQuery.data.methodologyNote}</p>
                    <ProvenanceBar
                      provider={cvmDetailQuery.data.provider}
                      timestamp={cvmDetailQuery.data.fetchedAtUtc}
                      attribution={cvmDetailQuery.data.attribution}
                    />
                  </>
                ) : null}
              </div>
            </section>
          )}

          {/* SEC EDGAR Company Facts XBRL (US equities fundamentals) */}
          {category === "global-equities" && (
            <section className="space-y-4 rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                    <FlagImage countryCode="US" original decorative />
                    {isPt ? "Fundamentos Oficiais EUA — SEC EDGAR (XBRL)" : "US Official Fundamentals — SEC EDGAR (XBRL)"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {isPt
                      ? "Escopo: emissores registrados na SEC dos Estados Unidos (10-K/10-Q) — não representa todos os mercados acionários mundiais. Sem múltiplos dependentes de preço não licenciado."
                      : "Scope: U.S. SEC-registered issuers only (10-K/10-Q) — does not represent all global equity markets. No unlicensed price-dependent multiples."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(US_SYMBOLS).map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => setSecSymbol(sym)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${secSymbol === sym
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
                <LoadingCard label={isPt ? "Consultando XBRL oficial na SEC EDGAR..." : "Querying official SEC EDGAR XBRL..."} />
              ) : secQuery.error ? (
                <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-xs text-foreground space-y-2">
                  <p className="font-semibold">
                    {isPt
                      ? `Consulta automatizada SEC EDGAR temporariamente indisponível para ${secSymbol}.`
                      : `Automated SEC EDGAR lookup is temporarily unavailable for ${secSymbol}.`}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={`https://www.sec.gov/edgar/browse/?CIK=${US_CIKS[secSymbol] ?? ""}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      {isPt ? "Abrir demonstrações oficiais na SEC EDGAR" : "Open official filings on SEC EDGAR"}{" "}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => secQuery.refetch()}
                      className="action-button"
                    >
                      {isPt ? "Tentar novamente" : "Retry"}
                    </button>
                  </div>
                </div>
              ) : secQuery.data ? (
                <div className="space-y-4">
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
                      {isPt ? "Demonstrações SEC EDGAR" : "SEC EDGAR Filings"} <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {secQuery.data.metrics.map((m) => (
                      <div key={m.tag} className="rounded-xl border border-border/60 bg-background/60 p-3.5">
                        <p className="text-[11px] text-muted-foreground">
                          {isPt ? m.labelPtBr : m.labelEnUs} ({m.form} · {m.fiscalPeriod})
                        </p>
                        <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                          {formatSecMetric(m.value, m.unit)}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          Ref: {m.endDate} · US-GAAP: {m.tag}
                        </p>
                      </div>
                    ))}
                  </div>

                  {secQuery.data.annualHistory && secQuery.data.annualHistory.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-border/60 text-muted-foreground">
                          <tr>
                            <th className="py-1.5 pr-3">{isPt ? "Ano Fiscal" : "Fiscal Year"}</th>
                            <th className="py-1.5 pr-3">{isPt ? "Encerramento" : "Period End"}</th>
                            <th className="py-1.5 pr-3">{isPt ? "Receita" : "Revenue"}</th>
                            <th className="py-1.5 pr-3">{isPt ? "Lucro Líq." : "Net Income"}</th>
                            <th className="py-1.5 pr-3">{isPt ? "Ativos" : "Assets"}</th>
                            <th className="py-1.5">{isPt ? "Patrimônio" : "Equity"}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {secQuery.data.annualHistory.map((row) => (
                            <tr key={row.fiscalYear}>
                              <td className="py-1.5 pr-3 font-semibold">FY {row.fiscalYear} ({row.form})</td>
                              <td className="py-1.5 pr-3 font-mono">{row.endDate}</td>
                              <td className="py-1.5 pr-3 font-mono tabular-nums">{formatCompactCurrency(row.revenue, "USD", language)}</td>
                              <td className="py-1.5 pr-3 font-mono tabular-nums">{formatCompactCurrency(row.netIncome, "USD", language)}</td>
                              <td className="py-1.5 pr-3 font-mono tabular-nums">{formatCompactCurrency(row.totalAssets, "USD", language)}</td>
                              <td className="py-1.5 font-mono tabular-nums">{formatCompactCurrency(row.stockholdersEquity, "USD", language)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {secQuery.data.methodologyNote && (
                    <p className="text-[11px] text-muted-foreground">{secQuery.data.methodologyNote}</p>
                  )}
                  <ProvenanceBar
                    provider={secQuery.data.provider}
                    timestamp={secQuery.data.fetchedAtUtc}
                    attribution={secQuery.data.attribution}
                  />
                </div>
              ) : null}
            </section>
          )}

          {/* Programmatic data is displayed only when the backend establishes availability and licensing */}
          {category === "crypto" && (
            <>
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
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
                    <div className="flex items-start gap-2">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span>
                        {isPt
                          ? "Preços de referência diários em USD (PriceUSD, 1d UTC), volume spot reportado (volume_reported_spot_usd_1d) e capitalização (CapMrktCurUSD) via Coin Metrics Community API (CC BY-NC 4.0). Variação diária calculada entre fechamentos consecutivos — não é variação móvel 24h em tempo real; métricas ausentes exibem —."
                          : "Daily USD reference prices (PriceUSD, 1d UTC), reported spot volume (volume_reported_spot_usd_1d), and market cap (CapMrktCurUSD) via Coin Metrics Community API (CC BY-NC 4.0). Daily change compares consecutive daily closes — not rolling 24h real-time; unavailable metrics show —."}
                      </span>
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <input
                        type="search"
                        value={cryptoFilter}
                        onChange={(e) => setCryptoFilter(e.target.value)}
                        placeholder={isPt ? "Filtrar criptoativo..." : "Filter crypto asset..."}
                        className="control-input pl-9"
                      />
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-border bg-card">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border/60 text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3">{isPt ? "Ativo" : "Asset"}</th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleSort("price")} className="inline-flex items-center gap-1 hover:text-foreground">
                              {isPt ? "Preço Ref. (USD)" : "Ref. Price (USD)"} <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleSort("changePercent")} className="inline-flex items-center gap-1 hover:text-foreground">
                              {isPt ? "Var. Diária %" : "Daily %"} <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleSort("volume")} className="inline-flex items-center gap-1 hover:text-foreground">
                              {isPt ? "Volume Spot (1d)" : "Spot Vol (1d)"} <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleSort("marketCap")} className="inline-flex items-center gap-1 hover:text-foreground">
                              {isPt ? "Capitalização" : "Market Cap"} <ArrowUpDown className="h-3 w-3" />
                            </button>
                          </th>
                          <th className="px-4 py-3">{isPt ? "Data Ref. (UTC)" : "Ref. Date (UTC)"}</th>
                          <th className="px-4 py-3">{isPt ? "Favorito" : "Favorite"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {sortedCrypto.map((asset) => {
                          const hasChange = asset.changePercent !== null && asset.changePercent !== undefined && asset.changePercent !== "";
                          const changeVal = hasChange ? Number(asset.changePercent) : 0;
                          const isSelected = selectedCrypto === asset.symbol;
                          return (
                            <tr
                              key={asset.canonicalId}
                              onClick={() => setSelectedCrypto(asset.symbol)}
                              className={`cursor-pointer transition-colors ${isSelected ? "bg-primary/10" : "hover:bg-accent/30"
                                }`}
                            >
                              <td className="px-4 py-3">
                                <p className="font-semibold text-foreground">{asset.symbol}</p>
                                <p className="text-[11px] text-muted-foreground">{asset.name}</p>
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums font-semibold">
                                {formatCryptoPrice(asset.price, asset.tradingCurrency, language)}
                              </td>
                              <td
                                className={`px-4 py-3 font-mono tabular-nums font-medium ${!hasChange
                                    ? "text-muted-foreground"
                                    : changeVal > 0
                                      ? "text-positive"
                                      : changeVal < 0
                                        ? "text-destructive"
                                        : "text-muted-foreground"
                                  }`}
                              >
                                {hasChange
                                  ? formatPercent(asset.changePercent, language, 2, true)
                                  : "—"}
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums">
                                {formatCompactCurrency(asset.volume, asset.tradingCurrency, language)}
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums">
                                {formatCompactCurrency(asset.marketCap, asset.tradingCurrency, language)}
                              </td>
                              <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                                <span>{formatUtcDate(asset.quoteTimestamp, language, "medium")}</span>
                                {asset.validityState === "stale" && (
                                  <span className="ml-1.5 rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-sans text-warning">
                                    {isPt ? "Defasado" : "Stale"}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                                <FavoriteToggleButton
                                  active={isFavorite(asset.canonicalId)}
                                  label={isPt ? `Favoritar ${asset.symbol}` : `Favorite ${asset.symbol}`}
                                  onClick={() =>
                                    toggleFavorite({
                                      canonicalId: asset.canonicalId,
                                      symbol: asset.symbol,
                                      name: asset.name,
                                      assetClass: asset.assetClass,
                                      route: `/markets/${category}?symbol=${encodeURIComponent(asset.symbol)}`,
                                    })
                                  }
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Coin Metrics daily historical chart with 30D / 90D / 365D timeframes */}
                  {selectedCrypto && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground">
                          {isPt
                            ? `Série Histórica Diária — ${selectedCrypto} (PriceUSD · 1d UTC)`
                            : `Daily Historical Series — ${selectedCrypto} (PriceUSD · 1d UTC)`}
                        </p>
                        <div className="flex gap-1.5" role="group" aria-label={isPt ? "Período do histórico cripto" : "Crypto history timeframe"}>
                          {([30, 90, 365] as const).map((days) => (
                            <button
                              key={days}
                              type="button"
                              onClick={() => setCryptoDays(days)}
                              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${cryptoDays === days
                                  ? "bg-primary text-primary-foreground"
                                  : "border border-border bg-card text-muted-foreground hover:text-foreground"
                                }`}
                            >
                              {days}D
                            </button>
                          ))}
                        </div>
                      </div>
                      {cryptoDetailQuery.isFetching && cryptoDetailQuery.data?.quote?.symbol !== selectedCrypto ? (
                        <LoadingCard label={isPt ? "Carregando série histórica diária..." : "Loading daily historical series..."} />
                      ) : cryptoDetailQuery.error ? (
                        <ErrorCard
                          message={(cryptoDetailQuery.error as Error).message}
                          onRetry={() => cryptoDetailQuery.refetch()}
                        />
                      ) : cryptoDetailQuery.data && cryptoDetailQuery.data.quote?.symbol === selectedCrypto && cryptoDetailQuery.data.history.length > 0 ? (
                        <FinancialSeriesChart
                          solid
                          title={
                            isPt
                              ? `${selectedCrypto} — Histórico Diário ${cryptoDays}D (USD · Coin Metrics)`
                              : `${selectedCrypto} — ${cryptoDays}D Daily History (USD · Coin Metrics)`
                          }
                          seriesLabel={isPt ? "Preço de referência (USD)" : "Reference price (USD)"}
                          points={cryptoDetailQuery.data.history.map((b) => ({
                            time: b.timestamp.slice(0, 10),
                            value: Number(b.close),
                          }))}
                          unit={
                            isPt
                              ? "Preço de referência diário em USD (1d UTC · Coin Metrics Community API · CC BY-NC 4.0)"
                              : "Daily USD reference price (1d UTC · Coin Metrics Community API · CC BY-NC 4.0)"
                          }


                        />
                      ) : null}
                    </div>
                  )}

                  {/* Mandatory Coin Metrics Community API CC BY-NC 4.0 attribution */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    {query.data.provider && (
                      <ProvenanceBar
                        provider={query.data.provider.displayName}
                        timestamp={query.data.items[0]?.ingestedAtUtc}
                        isStale={query.data.items.some((i) => i.validityState === "stale")}
                        attribution={query.data.provider.attributionText}
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href="https://docs.coinmetrics.io/"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        Coin Metrics Community API <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href="https://creativecommons.org/licenses/by-nc/4.0/"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        CC BY-NC 4.0 <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}
