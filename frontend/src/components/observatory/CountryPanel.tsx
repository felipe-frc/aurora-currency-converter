import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { compareSnapshot } from "./observatoryComparisons";
import { ArrowRight, Globe2, Info, X } from "lucide-react";
import { FlagImage } from "@/components/currency/FlagImage";
import { ErrorCard, LoadingCard } from "@/components/portal/StateCards";
import { platformApi } from "@/services/platformApi";
import { getCurrencyLabel } from "@/data/currencies";
import { formatNumber } from "@/utils/financialFormatters";
import type { ObservatoryCountry, ObservatoryIndicator, ObservatorySnapshot, ObservatoryValue } from "@/types/platform";
import { countryName, indicatorName, observatoryFrequency, observatoryMethodology, observatoryPeriod, observatoryProvider, observatoryRegion, observatoryUnit, observatoryValue } from "./observatoryFormat";
import { indicatorIcons } from "./observatoryIcons";
import { centres as financialCentres } from "@observatory/world-countries.json";
const Chart = lazy(() => import("@/components/charts/FinancialSeriesChart").then(m => ({ default: m.FinancialSeriesChart })));
const MarketChart = lazy(() => import("@/components/widgets/TradingViewWidgets").then(m => ({ default: m.TradingViewAdvancedChart })));
const compactNames: Record<string, [string, string]> = {
  unemployment: ["Desemprego · OIT", "Unemployment · ILO"], debt: ["Dívida gov. central/PIB", "Central govt debt/GDP"],
  marketCap: ["Capitalização de mercado", "Market capitalization"], listedCompanies: ["Empresas domésticas listadas", "Listed domestic companies"],
  fdiIn: ["IED · entradas líquidas", "FDI · net inflows"], fdiOut: ["IED · saídas líquidas", "FDI · net outflows"],
  exports: ["Exportações", "Exports"], imports: ["Importações", "Imports"], reserves: ["Reservas internacionais", "International reserves"],
};
function getTemporalBadge(value: ObservatoryValue | null | undefined, isPt: boolean): { label: string; title: string } | null {
  if (!value) return null;
  if (value.isStale) {
    return {
      label: isPt ? "Sincronização antiga" : "Stale sync",
      title: isPt ? "Referência ou sincronização antiga" : "Older reference or synchronization",
    };
  }
  if (!value.isLagged) return null;
  const freq = (value.frequency ?? "").toLowerCase();
  const refYear = Number(value.referenceDate?.slice(0, 4));
  const currentYear = new Date().getUTCFullYear();
  // Annual national accounts are published with a 1-2 year lag; only flag beyond normal cadence.
  if (freq === "annual") {
    if (!Number.isFinite(refYear) || currentYear - refYear <= 2) return null;
  } else {
    const refMs = Date.parse(value.referenceDate);
    const maxLagDays = freq === "quarterly" ? 270 : freq === "monthly" ? 120 : 14;
    if (Number.isFinite(refMs) && (Date.now() - refMs) / 86400_000 <= maxLagDays) return null;
  }
  return {
    label: isPt ? "Defasado" : "Lagged",
    title: isPt ? "Período de referência além da defasagem usual da fonte" : "Reference period beyond normal publication lag",
  };
}

function IndicatorCard({ definition, value, language, lead = false, selected, onSelect, onReset, children }: {
  definition: ObservatoryIndicator; value?: ObservatoryValue | null; language: string; lead?: boolean; selected?: boolean;
  onSelect?: () => void; onReset?: () => void; children?: ReactNode;
}) {
  const isPt = language === "pt-BR", Icon = indicatorIcons[definition.id as keyof typeof indicatorIcons] ?? Globe2;
  const fullName = indicatorName(definition, language), name = lead ? fullName : compactNames[definition.id]?.[isPt ? 0 : 1] ?? fullName;
  const temporalBadge = getTemporalBadge(value, isPt);
  return <article className={`observatory-metric${lead ? " observatory-metric-lead" : ""}${children ? " observatory-metric-integrated" : ""}`} data-selected={selected || undefined} data-indicator={definition.id} data-sign={["tradeBalance", "currentAccount"].includes(definition.id) ? !value || !Number.isFinite(Number(value.value)) ? "unavailable" : Number(value.value) > 0 ? "positive" : Number(value.value) < 0 ? "negative" : "zero" : undefined}>
    <div className="observatory-metric-reading">
      <h3 title={fullName}><Icon size={17} aria-hidden="true" />{name}</h3>
      <div className="observatory-metric-line">
        <p className="observatory-metric-value" title={value?.value}>{observatoryValue(value, language)}</p>
        <p className="observatory-metric-unit">{value ? <time dateTime={value.referenceDate}>{observatoryPeriod(value.period, language)}</time> : "—"}
          {definition.id === "policyRate" && <> · {isPt ? "a.a." : "p.a."}</>}
          {temporalBadge && <span className="observatory-warning" title={temporalBadge.title}> · {temporalBadge.label}</span>}
          {onReset && <button type="button" className="observatory-main-reset" onClick={onReset} aria-label={isPt ? "Retornar ao PIB nominal" : "Return to nominal GDP"}>↶ {isPt ? "PIB" : "GDP"}</button>}
        </p>
      </div>
      {onSelect && <button type="button" className="observatory-metric-select" aria-pressed={selected} aria-label={`${isPt ? "Exibir" : "Show"} ${fullName}`} onClick={onSelect} />}
      <details className="observatory-metric-details"><summary aria-label={`${isPt ? "Fonte e metodologia" : "Source and methodology"}: ${fullName}`} title={isPt ? "Fonte e metodologia" : "Source and methodology"}><Info size={15} aria-hidden="true" /><span className="sr-only">{isPt ? "Fonte e metodologia" : "Source and methodology"}</span></summary>
        <div className="observatory-metric-detail-content">
          <p>{fullName} · {observatoryUnit(definition.unit, language)}</p>
          {value ? <><a href={value.sourceUrl} target="_blank" rel="noreferrer" className="observatory-source">{observatoryProvider(value.provider, language)} · {value.sourceSeries}</a>
            <p>{observatoryMethodology(definition.id, value.methodology, language)}</p><p>{value.license} · {observatoryFrequency(value.frequency, language)}</p>
            <p>{isPt ? "Período de referência: " : "Reference period: "}<time dateTime={value.referenceDate}>{observatoryPeriod(value.period, language)}</time></p>
            {value.kind === "estimate" && <p>{isPt ? "Estimativa; não é projeção." : "Estimate; not a forecast."}</p>}
            <p>{isPt ? "Atualização técnica: " : "Technical sync: "}<time dateTime={value.syncedAtUtc}>{new Date(value.syncedAtUtc).toLocaleString(language)}</time></p>
            {value.sourceStatus && <p>{isPt ? "Status original: " : "Source status: "}{value.sourceStatus}</p>}</> : <p className="observatory-missing">{isPt ? "Sem observação disponível para esta economia." : "No observation available for this economy."}</p>}
        </div>
      </details>
    </div>{children}
  </article>;
}
interface PanelProps {
  snapshot?: ObservatorySnapshot;
  country: ObservatoryCountry; language: string; tab: string; closing: boolean;
  panelRef: RefObject<HTMLElement | null>; onTab: (tab: string) => void; onClose: () => void;
}
export function CountryPanel({ snapshot, country, language, tab, closing, panelRef, onTab, onClose }: PanelProps) {
  const isPt = language === "pt-BR", close = useRef<HTMLButtonElement>(null);
  const [marketHeight, setMarketHeight] = useState(280);
  const [selection, setSelection] = useState({ country: country.iso3, id: "gdp" });
  const [graphSelection, setGraphSelection] = useState({ country: country.iso3, id: "market" });
  const active = selection.country === country.iso3 ? selection.id : "gdp";
  const section = tab === "profile" ? "flows" : tab === "indicators" ? "overview" : tab;
  const [years, setYears] = useState(10);
  const query = useQuery({ queryKey: ["observatory", "country", country.iso3, section], queryFn: ({ signal }) => platformApi.getObservatoryCountry(country.iso3, section, signal), staleTime: 15 * 60_000 });
  const data = query.data?.country.iso3 === country.iso3 && query.data.tab === section ? query.data : undefined;
  const definition = data?.definitions.find(item => item.id === active);
  useLayoutEffect(() => {
    if (tab !== "markets" || !data) return;
    const body = panelRef.current?.querySelector<HTMLElement>(".observatory-panel-body");
    const content = body?.querySelector<HTMLElement>(".observatory-panel-content");
    const graph = content?.querySelector<HTMLElement>(".observatory-market-chart");
    if (!body || !content || !graph) return;
    const measure = () => {
      const other = content.getBoundingClientRect().height - graph.getBoundingClientRect().height;
      // Reserve the attribution plus the panel body's two-pixel bottom padding.
      const height = Math.max(280, Math.min(320, Math.floor(body.clientHeight - other - 27)));
      setMarketHeight(previous => previous === height ? previous : height);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(body); observer?.observe(content);
    return () => observer?.disconnect();
  }, [tab, data, language, panelRef]);

  // The existing read-only observatory contract exposes GDP and FX histories.
  // The generic economics endpoint rejects OBS codes and may fetch providers;
  // do not route visitor interactions through it or infer a history from a snapshot.
  const economicPoints = useMemo(() => active === "gdp" ? data?.gdpHistory.map(point => ({ time: point.referenceDate, value: Number(point.value) })) ?? [] : [], [active, data?.gdpHistory]);
  const comparison = snapshot?.indicator.id === "gdp" ? compareSnapshot(snapshot) : undefined;
  const rank = comparison?.positions.get(country.iso3);
  const growth = data?.indicators.growth;
  const annual = useMemo(() => {
    const sorted = [...(data?.gdpHistory ?? [])].sort((a,b) => a.referenceDate.localeCompare(b.referenceDate));
    // Compare adjacent calendar years only. Current USD growth differs from real GDP growth.
    return sorted.flatMap((point, i) => {
      const prev = sorted[i - 1];
      if (!prev || Number(point.period) !== Number(prev.period) + 1 || prev.unit !== point.unit ||
          prev.sourceSeries !== point.sourceSeries || prev.provider !== point.provider || !(Number(prev.value) > 0)) return [];
      const value = 100 * (Number(point.value) / Number(prev.value) - 1);
      return Number.isFinite(value) ? [{ time: point.referenceDate, value }] : [];
    });
  }, [data?.gdpHistory]);
  const cutoff = Number(annual[annual.length - 1]?.time.slice(0,4)) - years;
  const trend = useMemo(() => annual.filter(p => Number(p.time.slice(0,4)) > cutoff), [annual, cutoff]);
  const graphChoice = graphSelection.country === country.iso3 ? graphSelection.id : "market";
  // One source catalogue for the API and UI. Do not trust a stale cached API symbol.
  const centres = financialCentres.filter(centre => centre.iso3 === country.iso3);
  const market = centres[0];
  const marketSymbol = market?.market.widgetSymbol ?? market?.symbol ?? "";

  const marketGraph = graphChoice === "market";
  const fx = data?.fx.find(item => graphChoice === `fx:${item.currency}`) ?? data?.fx[0];
  const fxPoints = useMemo(() => fx?.history.map(point => ({ time: point.date, value: Number(point.value) })) ?? [], [fx?.history]);
  useEffect(() => { close.current?.focus({ preventScroll: true }); }, [country.iso3]);
  const tabs = [
    { id: "overview", label: isPt ? "Visão Econômica" : "Economic Overview" },
    { id: "indicators", label: isPt ? "Indicadores" : "Indicators" },
    { id: "markets", label: isPt ? "Mercados" : "Markets" },
    { id: "profile", label: isPt ? "Perfil do País" : "Country Profile" },
  ];
  const card = (id: string, lead = false, children?: ReactNode) => {
    const item = data?.definitions.find(d => d.id === id);
    return item && <IndicatorCard key={id} definition={item} value={data?.indicators[id]} language={language} lead={lead} selected={tab === "overview" && active === id} onSelect={tab === "overview" && !lead ? () => setSelection({ country: country.iso3, id }) : undefined} onReset={lead && tab === "overview" && active !== "gdp" ? () => setSelection({ country: country.iso3, id: "gdp" }) : undefined}>{children}</IndicatorCard>;
  };
  const exports = data?.indicators.exports, imports = data?.indicators.imports;
  const comparableTrade = exports && imports && exports.unit === imports.unit && exports.unit === "USD" && exports.period === imports.period && exports.frequency === imports.frequency && exports.provider === imports.provider && [exports.value, imports.value].every(raw => Number.isFinite(Number(raw)));
  const tradeMax = Math.max(Math.abs(Number(exports?.value ?? 0)), Math.abs(Number(imports?.value ?? 0)));
  const signedTrade = Number(exports?.value) < 0 || Number(imports?.value) < 0;
  return <aside ref={panelRef} className={`observatory-panel${closing ? " is-closing" : ""}`} aria-label={`${isPt ? "Economia de" : "Economy of"} ${countryName(country, language)}`}>
    <header className="observatory-panel-header"><FlagImage countryCode={country.iso2} original decorative /><div><h2>{countryName(country, language)}</h2><p>{country.iso3} · {observatoryRegion(country.region, language)} · {country.currencies.join(" · ") || (isPt ? "Moeda não identificada" : "Currency unavailable")}</p></div><button ref={close} type="button" onClick={onClose} aria-label={isPt ? "Fechar painel econômico" : "Close economic panel"}><X size={20} aria-hidden="true" /></button></header>
    <div role="tablist" aria-label={isPt ? "Dados econômicos" : "Economic data"} className="observatory-tabs">{tabs.map((item, index) => <button key={item.id} id={`observatory-tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls="observatory-tab-content" tabIndex={tab === item.id ? 0 : -1} onClick={() => onTab(item.id)} onKeyDown={event => { if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; onTab(next.id); document.getElementById(`observatory-tab-${next.id}`)?.focus(); } }}>{item.label}</button>)}</div>
    <div role="tabpanel" id="observatory-tab-content" aria-labelledby={`observatory-tab-${tab}`} className="observatory-panel-body" tabIndex={0}>
      {query.isPending ? <LoadingCard /> : query.isError ? <ErrorCard message={isPt ? "Dados do país temporariamente indisponíveis." : "Country data temporarily unavailable."} onRetry={() => void query.refetch()} /> : data && <div className="observatory-panel-content" data-tab={tab}>
        {tab === "overview" && <>{card(active, true, <div className="observatory-lead-chart">{economicPoints.length >= 2 ? <Suspense fallback={<div className="observatory-chart-placeholder" />}><Chart solid embedded title={`${definition ? indicatorName(definition, language) : ""} · ${isPt ? "histórico anual" : "annual history"}`} points={economicPoints} unit={definition?.unit} height={88} compactValues disableSma /></Suspense> : <p className="observatory-history-state" role="status">{isPt ? "Histórico não disponibilizado nesta integração. Valor e referência preservados." : "History not exposed by this integration. Value and reference retained."}</p>}</div>)}
          <div className="country-context">
            {rank && comparison && comparison.period === data.indicators.gdp?.period && <span>{isPt ? `PIB · ${rank}º de ${comparison.rows.length} economias` : `GDP · ${rank} of ${comparison.rows.length} economies`} · {comparison.period}</span>}
            {growth && <span className={Number(growth.value) < 0 ? "text-negative" : Number(growth.value) > 0 ? "text-positive" : ""}>{isPt ? "Crescimento real" : "Real growth"} · {Number(growth.value) > 0 && "+"}{observatoryValue(growth, language)} · {growth.period}</span>}
          </div>
          <div className="observatory-metric-grid country-highlights">
            {data.definitions.filter(d => ["inflation", "policyRate", "unemployment"].includes(d.id)).map(d => card(d.id))}
            {!data.definitions.some(d => ["inflation", "policyRate", "unemployment"].includes(d.id)) && data.definitions.filter(d => d.id !== "gdp").map(d => card(d.id))}
          </div>
          <section className="country-trend">
            <header><h3>{isPt ? "Variação anual do PIB nominal" : "Annual nominal GDP change"}</h3>
              <select aria-label={isPt ? "Período" : "Period"} value={years} onChange={e => setYears(Number(e.target.value))}>
                {[5,10,20].map(y => <option value={y} key={y}>{y} {isPt ? "anos" : "years"}</option>)}
              </select>
            </header>
            {trend.length > 1 ? <Suspense fallback={<LoadingCard />}><Chart solid embedded points={trend} title={isPt ? "PIB nominal · variação anual (%)" : "Nominal GDP · annual change (%)"} height={136} unit="%" disableSma /></Suspense> :
              <p className="observatory-panel-note">{trend.length === 1 ? trend[0].time.slice(0,4) + " · " + formatNumber(trend[0].value, language, 2, 2) + "%" : isPt ? "Sem anos consecutivos comparáveis." : "No comparable consecutive years."}</p>}
            <p className="observatory-panel-note">{isPt ? "Calculada em US$ correntes. Não mede crescimento real." : "Based on current USD. Does not measure real growth."} {data.indicators.gdp?.provider}</p>
          </section>
          <button type="button" className="action-button country-explore" onClick={() => onTab("indicators")}>{isPt ? "Análise completa" : "Full analysis"} · {countryName(country, language)} <ArrowRight size={16} /></button>
        </>}
        {tab === "indicators" && <><div className="observatory-metric-grid">{data.definitions.map(d => card(d.id))}</div>
          <p className="observatory-panel-note">{isPt ? "Referências e metodologias podem diferir entre indicadores." : "Periods and methodologies may differ between indicators."}</p>
          <button type="button" className="action-button" onClick={() => onTab("profile")}>{isPt ? "Ver fluxos econômicos" : "View economic flows"}</button></>}
        {tab === "markets" && <><div className="observatory-metric-grid">{data.definitions.map(item => card(item.id))}</div><section className="observatory-market-section"><div className="observatory-market-context">{centres.length ? <div><p>{centres[0].exchange}<small>{centres[0].city} · Natural Earth</small></p>{centres.length > 1 && <details><summary>{isPt ? "Outros centros" : "Other centres"} ({centres.length - 1})</summary>{centres.slice(1).map(centre => <p key={`${centre.city}-${centre.exchange}`}>{centre.exchange}<small>{centre.city} · Natural Earth</small></p>)}</details>}</div> : <p>{isPt ? "Centro financeiro não mapeado neste catálogo." : "Financial centre not mapped in this catalogue."}</p>}{fx ? <div><p><strong>USD/{fx.currency} · {formatNumber(fx.rate, language, 4, 6)}</strong></p><p>{fx.currency === "BRL" && isPt ? "Reais" : getCurrencyLabel(fx.currency, isPt ? "pt-BR" : "en-US")} {isPt ? "por USD" : "per USD"} · {observatoryPeriod(fx.referenceDate, language)}{fx.isStale && <span className="observatory-warning"> · {isPt ? "Sincronização antiga" : "Older synchronization"}</span>}</p></div> : <p>{country.currencies.includes("USD") ? isPt ? "USD é a moeda base desta comparação." : "USD is the base currency for this comparison." : isPt ? "Taxa ECB indisponível para a moeda desta economia." : "ECB reference rate unavailable for this economy's currency."}</p>}</div><div className="observatory-graph-toolbar"><div className="observatory-graph-switch" role="group" aria-label={isPt ? "Gráfico ativo" : "Active chart"}><h3>{isPt ? "Gráfico" : "Chart"}</h3><button type="button" aria-pressed={marketGraph} onClick={() => setGraphSelection({ country: country.iso3, id: "market" })}>{isPt ? "Bolsa" : "Exchange"}</button>{data.fx.map(item => <button key={item.currency} type="button" aria-pressed={!marketGraph && item.currency === fx?.currency} onClick={() => setGraphSelection({ country: country.iso3, id: `fx:${item.currency}` })}>USD/{item.currency}</button>)}</div><details className="observatory-market-method"><summary aria-label={isPt ? "Fonte e metodologia cambial" : "Exchange-rate source and methodology"} title={isPt ? "Fonte e metodologia cambial" : "Exchange-rate source and methodology"}><Info size={17} aria-hidden="true" /><span className="sr-only">{isPt ? "Fonte e metodologia cambial" : "Exchange-rate source and methodology"}</span></summary><p>{fx?.provider} · {fx?.unit}</p><p>{isPt ? "Taxa diária de referência; histórico mensal. Não é cotação em tempo real." : "Daily reference rate; monthly history. Not a real-time quote."}</p></details></div><div className="observatory-market-chart" style={{ minHeight: marketHeight + 25 }}>{marketGraph ? <Suspense fallback={<div className="observatory-chart-placeholder" />}><MarketChart key={`${country.iso3}:${marketSymbol}`} solid embedded isolated symbol={marketSymbol} marketName={market?.market.name} marketKind={market?.market.instrument === "cfd" ? "cfd" : "index"} marketProvider={market?.market.provider} unavailable={market?.market.embed !== "verified"} height={marketHeight} /></Suspense> : fxPoints.length >= 2 && fx ? <Suspense fallback={<div className="observatory-chart-placeholder" />}><Chart solid embedded title={`USD/${fx.currency}`} unit={fx.unit} height={marketHeight} points={fxPoints} disableSma /></Suspense> : <p className="observatory-history-state">{isPt ? "Série gráfica indisponível." : "Chart series unavailable."}</p>}</div></section></>}
        {tab === "profile" && <><h3>{isPt ? "Perfil e fluxos econômicos" : "Profile and economic flows"}</h3>
          <p className="observatory-panel-note">{countryName(country, language)} · {country.iso2} / {country.iso3} · {observatoryRegion(country.region, language)} · {country.currencies.map(c => getCurrencyLabel(c, isPt ? "pt-BR" : "en-US")).join(", ") || "—"}</p>
          <section className="observatory-trade"><div className="observatory-metric-grid">{["exports", "imports"].map(id => <div key={id}>{card(id)}{comparableTrade && <div className="observatory-trade-track" data-trade={id} data-signed={signedTrade} aria-hidden="true"><i style={{ width: `${tradeMax ? Math.abs(Number(data.indicators[id]?.value)) / tradeMax * (signedTrade ? 50 : 100) : 0}%`, left: `${signedTrade ? Number(data.indicators[id]?.value) < 0 ? 50 - Math.abs(Number(data.indicators[id]?.value)) / (tradeMax || 1) * 50 : 50 : 0}%` }} data-negative={Number(data.indicators[id]?.value) < 0} /></div>}</div>)}</div>{!comparableTrade && <p className="observatory-panel-note">{isPt ? "Comparação proporcional indisponível: unidade, fonte ou período não comparáveis." : "Proportional comparison unavailable: incompatible unit, source or period."}</p>}{card("tradeBalance", true)}</section><div className="observatory-metric-grid">{["fdiIn", "fdiOut", "currentAccount", "reserves"].map(id => card(id))}</div><p className="observatory-panel-note">{isPt ? "Fluxos agregados por economia; reservas são estoques. Não representam fluxos bilaterais." : "Aggregated country flows; reserves are stocks. They do not represent bilateral flows."}</p></>}
      </div>}
    </div>
  </aside>;
}
