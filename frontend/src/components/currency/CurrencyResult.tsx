import { useLanguage } from "@/contexts/useLanguage";
import type { ConversionResult } from "@/types/currency";
import { formatCurrency } from "@/utils/formatCurrency";

export function CurrencyResult({ result }: { result: ConversionResult | null }) {
  const { language } = useLanguage();
  return <output className="fx-converted-value" aria-label={language === "pt-BR" ? "Valor convertido" : "Converted amount"} aria-live="polite">{result ? formatCurrency(result.exactResult ?? result.result, result.to, language) : "—"}</output>;
}
