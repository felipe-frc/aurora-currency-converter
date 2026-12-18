import { CurrencyResult } from "@/components/currency/CurrencyResult";
import { CurrencySelect } from "@/components/currency/CurrencySelect";
import { FavoritesList } from "@/components/currency/FavoritesList";
import { FavoriteToggleButton } from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import type { useCurrencyConverter } from "@/hooks/useCurrencyConverter";
import { invertRate } from "@/utils/currencyCalculations";
import { formatExchangeRate, formatUtcDate } from "@/utils/financialFormatters";
import { formatCurrency } from "@/utils/formatCurrency";
import { ArrowRight, ArrowRightLeft, Calculator, Check, Copy } from "lucide-react";
import { useState } from "react";

export default function Home({ converter }: { converter: ReturnType<typeof useCurrencyConverter> }) {
  const { t, language } = useLanguage(), isPt = language === "pt-BR";
  const { amount, setAmount, fromCurrency, setFromCurrency, toCurrency, setToCurrency, result, reference, loading, error, favorites, maxFavoritesLength, swapCurrencies, addToFavorites, removeFavorite, clearFavorites, applyFavorite } = converter;
  const [copyState, setCopyState] = useState({ value: "", message: "", ok: false });
  const favorite = favorites.some(item => item.from === fromCurrency && item.to === toCurrency);
  const directRateRaw = reference ? (reference.exactRate ?? String(reference.rate)) : null;
  const inverseRateRaw = directRateRaw ? invertRate(directRateRaw) : null;
  const displayResult = result ? formatCurrency(result.exactResult ?? result.result, result.to, language) : "";
  const copyResult = async () => {
    if (!displayResult) return;
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(displayResult);
      setCopyState({ value: displayResult, ok: true, message: isPt ? "Resultado copiado" : "Result copied" });
    } catch { setCopyState({ value: displayResult, ok: false, message: isPt ? "Selecione o valor para copiar neste navegador." : "Select the value to copy in this browser." }); }
  };
  return <section className="fx-card fx-converter" aria-labelledby="fx-converter-title">
    <header className="fx-section-heading"><h2 id="fx-converter-title"><Calculator size={20} aria-hidden="true" />{isPt ? "Conversor de moedas" : "Currency converter"}</h2><FavoriteToggleButton active={favorite} label={t("saveFavorite")} onClick={() => favorite ? removeFavorite(fromCurrency, toCurrency) : addToFavorites()} /></header>
    <div className="fx-amount-entry"><label htmlFor="amount">{t("amount")}</label><div className="fx-money-field"><input id="amount" type="number" inputMode="decimal" min="0.01" max="1000000000000" step="any" value={amount} onChange={event => setAmount(event.target.value)} /><span>{fromCurrency}</span></div></div>
    <div className="fx-pair-controls">
      <div><span className="fx-control-label">{t("from")}</span><CurrencySelect id="from-currency" label={t("from")} value={fromCurrency} onValueChange={setFromCurrency} /></div>
      <button type="button" className="fx-icon-button fx-swap" onClick={swapCurrencies} aria-label={t("swapCurrencies")}><ArrowRightLeft size={17} /></button>
      <div><span className="fx-control-label">{t("to")}</span><CurrencySelect id="to-currency" label={t("to")} value={toCurrency} onValueChange={setToCurrency} /></div>
    </div>
    {amount.trim() && (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > 1e12) && <p role="status" className="fx-error">{t("invalidAmount")}</p>}
    {error && <p role="alert" className="fx-error">{error}</p>}
    <div className="fx-result" aria-label={isPt ? "Resultado da conversão" : "Conversion result"}>
      <div className="fx-result-heading"><span>{isPt ? "Você recebe" : "You receive"}</span><button type="button" className="fx-icon-button" disabled={!result} onClick={() => void copyResult()} aria-label={isPt ? "Copiar resultado" : "Copy result"}>{copyState.ok && copyState.value === displayResult && displayResult ? <Check size={16} /> : <Copy size={16} />}</button></div>
      <CurrencyResult result={result} />
      {result && <p className="fx-equivalence">{formatCurrency(amount, fromCurrency, language)} <ArrowRight size={14} aria-hidden="true" /> {displayResult}</p>}
      <p className="fx-copy-status" role="status">{copyState.value === displayResult ? copyState.message : ""}</p>
    </div>
    <div className="fx-converter-reference">{reference && directRateRaw && inverseRateRaw ? <><p>1 {fromCurrency} <ArrowRight size={14} aria-hidden="true" /> {formatExchangeRate(directRateRaw, language)} {toCurrency}</p><p>1 {toCurrency} = {formatExchangeRate(inverseRateRaw, language)} {fromCurrency}</p><p>{reference.provider ?? (fromCurrency === toCurrency ? isPt ? "Identidade monetária" : "Currency identity" : isPt ? "Fonte indisponível" : "Source unavailable")} · {formatUtcDate(reference.quoteTimestamp, language, "medium")}{reference.isStale && <span className="fx-warning"> · {isPt ? "Referência antiga" : "Older reference"}</span>}</p></> : <p role="status">{loading ? isPt ? "Carregando taxa de referência…" : "Loading reference rate…" : isPt ? "Taxa de referência indisponível." : "Reference rate unavailable."}</p>}</div>
    <FavoritesList favorites={favorites} maxFavoritesLength={maxFavoritesLength} onApplyFavorite={applyFavorite} onRemoveFavorite={removeFavorite} onClearFavorites={clearFavorites} />
  </section>;
}
