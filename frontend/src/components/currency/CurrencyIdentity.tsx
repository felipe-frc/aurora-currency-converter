import { FlagImage } from "./FlagImage";
import { getCurrencyLabel } from "@/data/currencies";
import { useLanguage } from "@/contexts/useLanguage";

export function CurrencyIdentity({ code, name = false }: { code: string; name?: boolean }) {
  const { language } = useLanguage();
  return <span className="fx-currency-identity"><FlagImage code={code} original decorative /><strong>{code}</strong>{name && <span>{getCurrencyLabel(code, language)}</span>}</span>;
}
