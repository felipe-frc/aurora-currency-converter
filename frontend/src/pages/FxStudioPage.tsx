import { CurrencyIdentity } from "@/components/currency/CurrencyIdentity";
import { CurrencySelect } from "@/components/currency/CurrencySelect";
import { HistoryList } from "@/components/currency/HistoryList";
import { PageHeader } from "@/components/portal/PageHeader";
import { BackendUnavailableBanner, ErrorCard, FavoriteToggleButton, LoadingCard, ProvenanceBar } from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { CURRENCIES, getCurrencyLabel } from "@/data/currencies";
import { MAX_CONVERSION_AMOUNT, useCurrencyConverter } from "@/hooks/useCurrencyConverter";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { usePortalFavorites } from "@/hooks/usePortalFavorites";
import { getPortalCopy } from "@/i18n/portalTranslations";
import Home from "@/pages/Home";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import { downloadCsv } from "@/utils/csvExport";
import { invertRate, multiplyCurrency } from "@/utils/currencyCalculations";
import { formatExchangeRate, formatPercent, formatUtcDate, getAdaptiveRatePrecision, localizeFrequency, localizeResolutionMode } from "@/utils/financialFormatters";
import { formatCurrency } from "@/utils/formatCurrency";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowLeftRight, ArrowRight, ArrowUp, ChartNoAxesCombined, Download, Globe2, Info, Search, SlidersHorizontal, TrendingUp, X } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import "./FxStudioPage.css";
const FinancialSeriesChart = lazy(() => import("@/components/charts/FinancialSeriesChart").then(module => ({ default: module.FinancialSeriesChart })));
const MAJOR_BASKET = ["BRL", "EUR", "GBP", "JPY", "CHF", "CAD"];
const validCurrency = (code: string | null, fallback: string) => CURRENCIES.some(currency => currency.code === code) ? code! : fallback;
const validBasket = (value: unknown): value is string[] => Array.isArray(value) && value.length <= CURRENCIES.length && new Set(value).size === value.length && value.every(code => typeof code === "string" && CURRENCIES.some(currency => currency.code === code));
const isWeekendIsoDate = (isoDate: string): boolean => {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
};

export default function FxStudioPage() {
  const { language } = useLanguage(), isPt = language === "pt-BR", t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured(), { isFavorite, toggleFavorite } = usePortalFavorites();
  const params = new URLSearchParams(window.location.search);
  const converter = useCurrencyConverter({ autoQuote: backendEnabled, initialFrom: validCurrency(params.get("base"), "BRL"), initialTo: validCurrency(params.get("quote"), "USD") });
  const base = converter.fromCurrency, quote = converter.toCurrency;
  const [rangeDays, setRangeDays] = useState(() => [30, 90, 365].includes(Number(params.get("days"))) ? Number(params.get("days")) : 90);
  const [batchAmount, setBatchAmount] = useState("1000"), [basketBase, setBasketBase] = useState("USD"), [basketStarted, setBasketStarted] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false), [basketSearch, setBasketSearch] = useState("");
  const basketPopoverRef = useRef<HTMLDivElement>(null);
  const [basket, setBasket] = useLocalStorage("aurora_fx_basket", MAJOR_BASKET, validBasket);
  useEffect(() => {
    if (!basketOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setBasketOpen(false); };
    const onPointerDown = (event: MouseEvent) => { if (basketPopoverRef.current && !basketPopoverRef.current.contains(event.target as Node)) setBasketOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => { window.removeEventListener("keydown", onKeyDown); document.removeEventListener("mousedown", onPointerDown); };
  }, [basketOpen]);
  const [nowMs] = useState(() => Date.now());
  const toDate = new Date(nowMs).toISOString().slice(0, 10), fromDate = new Date(nowMs - rangeDays * 86400_000).toISOString().slice(0, 10);
  const historyQuery = useQuery({ queryKey: ["fx-history", base, quote, fromDate, toDate], queryFn: ({ signal }) => platformApi.getAllHistoricalRates(base, quote, fromDate, toDate, signal), enabled: backendEnabled && base !== quote, staleTime: 300_000 });
  const history = historyQuery.data?.base === base && historyQuery.data.quote === quote ? historyQuery.data : undefined;
  const points = useMemo(() => {
    if (!history) return [];
    const isDaily = (history.granularity ?? "daily").toLowerCase() === "daily";
    const byDate = new Map<string, { time: string; value: number; rawRate: string }>();
    for (const point of history.points) {
      const numeric = Number(point.rate);
      if (!point.referenceDate || !Number.isFinite(numeric) || numeric <= 0) continue;
      if (isDaily && isWeekendIsoDate(point.referenceDate)) continue;
      byDate.set(point.referenceDate, { time: point.referenceDate, value: numeric, rawRate: point.rate });
    }
    return [...byDate.values()].sort((a, b) => a.time.localeCompare(b.time));
  }, [history]);
  const stats = useMemo(() => points.length ? { high: Math.max(...points.map(point => point.value)), low: Math.min(...points.map(point => point.value)), change: points.length > 1 ? (points[points.length - 1].value / points[0].value - 1) * 100 : null } : undefined, [points]);
  const chartPrecision = useMemo(() => getAdaptiveRatePrecision(points[points.length - 1]?.value).max, [points]);
  const targets = basket.filter(code => code !== basketBase);
  const batchQuery = useQuery({ queryKey: ["fx-basket", basketBase, targets.join(",")], queryFn: ({ signal }) => platformApi.convertBatch(targets.map(to => ({ from: basketBase, to, amount: "1" })), signal), enabled: backendEnabled && basketStarted && targets.length > 0, staleTime: 300_000 });
  const validAmount = !!batchAmount.trim() && Number.isFinite(Number(batchAmount)) && Number(batchAmount) > 0 && Number(batchAmount) <= MAX_CONVERSION_AMOUNT;
  const pairCanonicalId = `FX:GLOBAL:${base}_${quote}`, reference = converter.reference;
  const directRateRaw = reference ? (reference.exactRate ?? String(reference.rate)) : null;
  const inverseRateRaw = directRateRaw ? invertRate(directRateRaw) : null;
  const change = stats?.change;
  const exportCsv = () => { if (history && points.length) downloadCsv(`meridian-fx-${base}-${quote}-${fromDate}-to-${toDate}.csv`, ["ReferenceDate", "Base", "Quote", "Rate", "Granularity", "Provider"], points.map(point => [point.time, base, quote, point.rawRate, history.granularity, history.provider])); };
  return <div className="fx-studio">
    <PageHeader title={t.fx.title} description={isPt ? "Converta, compare e acompanhe referências verificáveis." : "Convert, compare and track verifiable reference rates."} eyebrow="Currency Studio" icon={Globe2}><span className="fx-reference-badge"><Info size={16} aria-hidden="true" />{isPt ? "Câmbio de referência" : "Reference exchange rates"}</span></PageHeader>
    <section className="fx-card fx-panorama" aria-label={isPt ? "Panorama cambial" : "Exchange-rate overview"}>
      <div className="fx-panorama-pair"><span className="fx-eyebrow">{isPt ? "Par selecionado" : "Selected pair"}</span><div><CurrencyIdentity code={base} /><ArrowRight size={19} aria-hidden="true" /><CurrencyIdentity code={quote} /></div><p>{getCurrencyLabel(base, language)} / {getCurrencyLabel(quote, language)}</p></div>
      <div className="fx-panorama-rate"><span>{isPt ? "Taxa de referência" : "Reference rate"}</span><strong>{directRateRaw ? formatExchangeRate(directRateRaw, language) : "—"}</strong><small>{directRateRaw ? `1 ${base} = ${formatExchangeRate(directRateRaw, language)} ${quote}` : converter.loading ? isPt ? "Carregando referência…" : "Loading reference…" : isPt ? "Referência indisponível" : "Reference unavailable"}</small></div>
      <div className="fx-panorama-stat"><span>{isPt ? "Taxa inversa" : "Inverse rate"}</span><strong>{inverseRateRaw ? formatExchangeRate(inverseRateRaw, language) : "—"}</strong><small>{quote} / {base}</small></div>
      <div className="fx-panorama-stat"><span>{isPt ? "Variação no período" : "Period change"}</span><strong className={change == null || change === 0 ? "" : change > 0 ? "fx-positive" : "fx-negative"}>{change == null ? "—" : formatPercent(change, language, 2, true)}</strong><small>{points.length > 1 ? `${formatUtcDate(points[0].time, language, "short")} → ${formatUtcDate(points[points.length - 1].time, language, "short")}` : isPt ? "Histórico comparável indisponível" : "Comparable history unavailable"}</small></div>
      <div className="fx-panorama-stat"><span>{isPt ? "Máxima e mínima" : "High and low"} · {rangeDays}D</span><div className="fx-high-low"><div className="fx-high-low-item"><span className="fx-high-low-label fx-positive"><ArrowUp size={13} aria-hidden="true" />{isPt ? "Máx." : "High"}</span><strong>{stats ? formatExchangeRate(stats.high, language) : "—"}</strong></div><div className="fx-high-low-item"><span className="fx-high-low-label fx-negative"><ArrowDown size={13} aria-hidden="true" />{isPt ? "Mín." : "Low"}</span><strong>{stats ? formatExchangeRate(stats.low, language) : "—"}</strong></div></div><small>{rangeDays}D · {quote}</small></div>
      <p className="fx-panorama-source">{isPt ? "Taxa" : "Rate"}: {reference?.provider ?? "—"} · {formatUtcDate(reference?.quoteTimestamp, language, "medium")}{reference?.isStale && <span className="fx-warning"> · {isPt ? "Referência antiga" : "Older reference"}</span>}{history && <> · {isPt ? "Série" : "Series"}: {history.provider} · {points.length} {isPt ? "observações em dias úteis" : "business-day observations"}</>}</p>
    </section>
    {!backendEnabled && <BackendUnavailableBanner />}
    <div className="fx-main-grid">
      <Home converter={converter} />
      <section className="fx-card fx-history" aria-labelledby="fx-history-title">
        <header className="fx-section-heading"><h2 id="fx-history-title"><ChartNoAxesCombined size={22} aria-hidden="true" />{t.fx.historyTitle}</h2><FavoriteToggleButton active={isFavorite(pairCanonicalId)} label={isPt ? `Favoritar histórico ${base}/${quote}` : `Favorite history ${base}/${quote}`} onClick={() => toggleFavorite({ canonicalId: pairCanonicalId, symbol: `${base}/${quote}`, name: `${isPt ? "Histórico cambial" : "FX history"} · ${rangeDays}D`, assetClass: "FiatCurrency", route: `/fx?base=${base}&quote=${quote}&days=${rangeDays}` })} /></header>
        <div className="fx-history-toolbar"><div className="fx-history-pair"><CurrencyIdentity code={base} /><ArrowLeftRight size={15} aria-hidden="true" /><CurrencyIdentity code={quote} /></div><div className="fx-periods" role="group" aria-label={isPt ? "Período do histórico" : "History period"}>{[30, 90, 365].map(days => <button key={days} type="button" aria-pressed={rangeDays === days} onClick={() => setRangeDays(days)}>{days}D</button>)}</div><button type="button" className="fx-icon-button" aria-label={t.exportCsv} title={t.exportCsv} disabled={!points.length} onClick={exportCsv}><Download size={18} /></button></div>
        {!backendEnabled ? <p role="status">{isPt ? "Histórico indisponível neste ambiente." : "History unavailable in this environment."}</p> : base === quote ? <p role="status">{isPt ? "Par de identidade: taxa 1. Não é uma série de mercado." : "Identity pair: rate 1. This is not a market time series."}</p> : historyQuery.isPending ? <LoadingCard /> : historyQuery.isError ? <ErrorCard message={isPt ? "Histórico cambial indisponível." : "Exchange-rate history unavailable."} onRetry={() => void historyQuery.refetch()} /> : points.length ? <Suspense fallback={<LoadingCard />}><FinancialSeriesChart solid title={`${base}/${quote}`} seriesLabel={isPt ? "Taxa de referência" : "Reference rate"} unit={localizeFrequency(history!.granularity, language)} height={284} points={points} initialSma pricePrecision={chartPrecision} /></Suspense> : <p role="status">{isPt ? "Sem observações reais para este par e período." : "No actual observations for this pair and period."}</p>}
        {history && <ProvenanceBar provider={history.provider} />}
        <p className="fx-methodology"><Info size={15} aria-hidden="true" />{isPt ? "Referências publicadas em dias úteis; não incluem spread, tarifas ou IOF. Variação e extremos usam apenas a série disponível, que pode ter fonte e data diferentes da taxa atual." : "Business-day reference rates exclude spreads, fees and transaction taxes. Change and extremes use only the available series; its source and date may differ from the current reference."}</p>
      </section>
    </div>
    {!!converter.history.length && <details className="fx-card fx-conversion-log"><summary>{isPt ? "Conversões recentes" : "Recent conversions"} <span>{converter.history.length}/{converter.maxHistoryLength}</span></summary><HistoryList history={converter.history} maxHistoryLength={converter.maxHistoryLength} onClearHistory={converter.clearHistory} /></details>}
    <section className="fx-card fx-basket" aria-labelledby="fx-basket-title"><header className="fx-section-heading"><div><h2 id="fx-basket-title"><TrendingUp size={22} aria-hidden="true" />{t.fx.batchTitle}</h2><p>{isPt ? "Uma referência, várias moedas. Cálculo local com as taxas da cesta em cache." : "One reference, multiple currencies. Local calculation using cached basket rates."}</p></div><div ref={basketPopoverRef} className="fx-basket-customize"><button type="button" className="fx-basket-customize-trigger" aria-expanded={basketOpen} aria-haspopup="dialog" onClick={() => setBasketOpen(prev => !prev)}><SlidersHorizontal size={17} aria-hidden="true" />{isPt ? "Personalizar moedas" : "Customize currencies"}</button>{basketOpen && <div role="dialog" aria-label={isPt ? "Selecionar moedas da cesta" : "Select basket currencies"} className="fx-basket-popover"><div className="fx-currency-search"><Search size={15} aria-hidden="true" /><input type="search" value={basketSearch} onChange={e => setBasketSearch(e.target.value)} placeholder={isPt ? "Buscar moeda…" : "Search currency…"} aria-label={isPt ? "Buscar moeda na cesta" : "Search basket currency"} /><button type="button" className="fx-icon-button" aria-label={isPt ? "Fechar seletor" : "Close selector"} onClick={() => setBasketOpen(false)}><X size={15} /></button></div><div className="fx-basket-options">{CURRENCIES.filter(currency => currency.code !== basketBase && (!basketSearch.trim() || currency.code.toLowerCase().includes(basketSearch.trim().toLowerCase()) || getCurrencyLabel(currency.code, language).toLowerCase().includes(basketSearch.trim().toLowerCase()))).map(currency => <label key={currency.code}><input type="checkbox" checked={basket.includes(currency.code)} onChange={event => setBasket(previous => event.target.checked ? [...previous, currency.code] : previous.filter(code => code !== currency.code))} /><CurrencyIdentity code={currency.code} name /></label>)}</div></div>}</div></header>
      <div className="fx-basket-controls"><div className="fx-money-group"><label htmlFor="batch-amount">{isPt ? "Valor base" : "Base amount"}</label><div className="fx-money-field"><input id="batch-amount" type="number" inputMode="decimal" min="0.01" max={MAX_CONVERSION_AMOUNT} step="any" value={batchAmount} onChange={event => setBatchAmount(event.target.value)} /><CurrencySelect id="basket-base" label={isPt ? "Moeda base da cesta" : "Basket base currency"} value={basketBase} onValueChange={setBasketBase} /></div></div><button type="button" className="fx-primary-button" disabled={!backendEnabled || !validAmount || !targets.length || batchQuery.isFetching} onClick={() => { if (!basketStarted) setBasketStarted(true); else if (batchQuery.isStale || batchQuery.isError) void batchQuery.refetch(); }}>{batchQuery.isFetching ? isPt ? "Carregando referências…" : "Loading reference rates…" : t.fx.convertBatchBtn}</button></div>
      {!validAmount && <p role="status" className="fx-error">{isPt ? "Informe um valor positivo de até 1 trilhão." : "Enter a positive amount up to 1 trillion."}</p>}
      {batchQuery.isError && <ErrorCard message={isPt ? "Referências da cesta indisponíveis." : "Basket reference rates unavailable."} onRetry={() => void batchQuery.refetch()} />}
      {!targets.length ? <p role="status">{isPt ? "Selecione ao menos uma moeda diferente da origem." : "Select at least one currency other than the base."}</p> : <div className="fx-basket-grid">{targets.map(target => {
        const item = batchQuery.data?.items.find(row => row.from === basketBase && row.to === target && Number(row.rate) > 0 && Number.isFinite(Number(row.rate)));
        const basketStatusText = item
          ? `1 ${basketBase} = ${formatExchangeRate(item.rate, language)} ${target}`
          : !backendEnabled
            ? isPt ? "Ambiente sem backend" : "Backend unavailable"
            : !basketStarted
              ? isPt ? "Aguardando conversão" : "Awaiting conversion"
              : batchQuery.isFetching
                ? isPt ? "Carregando referência…" : "Loading reference…"
                : batchQuery.isError
                  ? isPt ? "Erro ao consultar" : "Lookup failed"
                  : isPt ? "Referência indisponível" : "Reference unavailable";
        return <article key={target} className="fx-basket-card"><CurrencyIdentity code={target} /><h3>{getCurrencyLabel(target, language)}</h3><strong>{item && validAmount ? formatCurrency(multiplyCurrency(batchAmount, item.rate, target, item.roundingPolicy), target, language) : "—"}</strong><p>{basketStatusText}</p>{item && <small>{item.provider} · {formatUtcDate(item.quoteTimestamp, language, "medium")} · {localizeResolutionMode(item.resolutionMode, language)}{item.isStale && <span className="fx-warning"> · {isPt ? "Referência antiga" : "Older reference"}</span>}</small>}</article>;
      })}</div>}
    </section>
  </div>;
}
