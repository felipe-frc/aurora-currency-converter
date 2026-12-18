import { CurrencyIdentity } from "./CurrencyIdentity";
import { useLanguage } from "@/contexts/useLanguage";
import type { ConversionResult } from "@/types/currency";
import { formatCurrency, formatExchangeRate } from "@/utils/formatCurrency";
import { ArrowRight, Trash2 } from "lucide-react";
import type { CSSProperties } from "react";

type HistoryListProps = { history: ConversionResult[]; maxHistoryLength: number; cardStyle?: CSSProperties; onClearHistory: () => void };
const formatTimestamp = (timestamp: string, locale: string) => Number.isNaN(Date.parse(timestamp)) ? timestamp : new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "medium" }).format(new Date(timestamp));
export function HistoryList({ history, maxHistoryLength, cardStyle, onClearHistory }: HistoryListProps) {
  const { language, t } = useLanguage();
  if (!history.length) return null;
  return <section className="fx-log" style={cardStyle}><header className="fx-section-heading"><h3>{t("history")} ({history.length}/{maxHistoryLength})</h3><button type="button" className="fx-icon-button" onClick={onClearHistory} aria-label={t("clearHistory")}><Trash2 size={17} /></button></header><ol>{history.map((item, index) => <li key={`${item.timestamp}-${index}`}><div className="fx-log-pair"><CurrencyIdentity code={item.from} /><span>{formatCurrency(item.amount, item.from, language)}</span><ArrowRight size={14} aria-hidden="true" /><CurrencyIdentity code={item.to} /><strong>{formatCurrency(item.exactResult ?? item.result, item.to, language)}</strong></div><p>{t("rate")}: 1 {item.from} = {formatExchangeRate(item.rate, language)} {item.to} · {formatTimestamp(item.timestamp, language)}</p></li>)}</ol></section>;
}
