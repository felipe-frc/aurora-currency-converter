import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Search } from "lucide-react";
import { CURRENCIES } from "@/data/currencies";
import { currencyFlagRegion } from "@/data/flags";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/contexts/useLanguage";
import { CurrencyIdentity } from "./CurrencyIdentity";

type CurrencySelectProps = { id: string; label: string; value: string; onValueChange: (value: string) => void; className?: string; triggerStyle?: CSSProperties };
const searchable = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();

export function CurrencySelect({ id, label, value, onValueChange, className = "", triggerStyle }: CurrencySelectProps) {
  const { language } = useLanguage(), [open, setOpen] = useState(false), [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null), isPt = language === "pt-BR";
  const regions = useMemo(() => new Intl.DisplayNames([language], { type: "region" }), [language]);
  const currencies = useMemo(() => CURRENCIES.filter(currency => {
    const region = currencyFlagRegion(currency.code);
    return searchable(`${currency.code} ${currency.names[language]} ${region ? regions.of(region) : ""}`).includes(searchable(search));
  }), [language, regions, search]);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return <div className={`fx-currency-select ${className}`}>
    <label className="sr-only" id={`${id}-label`}>{label}</label>
    <Select open={open} onOpenChange={next => { setOpen(next); if (next) setSearch(""); }} value={value} onValueChange={onValueChange}>
      <SelectTrigger aria-labelledby={`${id}-label`} className="fx-currency-trigger border-border bg-card text-foreground" style={triggerStyle}><SelectValue><CurrencyIdentity code={value} name /></SelectValue></SelectTrigger>
      <SelectContent position="popper" sideOffset={8} align="end" className="fx-currency-menu border-border bg-card text-foreground" scrollAreaClassName="fx-currency-options" viewportClassName="min-w-full">
        <div className="fx-currency-search"><Search size={17} aria-hidden="true" /><input ref={input} aria-label={`${label}: ${isPt ? "pesquisar moeda ou país" : "search currency or country"}`} placeholder={isPt ? "Moeda, código ou país…" : "Currency, code or country…"} value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => {
          if (!["ArrowDown", "ArrowUp", "Escape", "Tab"].includes(event.key)) event.stopPropagation();
          if (event.key === "Enter" && currencies[0]) { event.preventDefault(); onValueChange(currencies[0].code); setOpen(false); }
        }} /></div>
        {currencies.map(currency => <SelectItem key={currency.code} value={currency.code} className="fx-currency-option text-foreground focus:bg-muted focus:text-foreground"><CurrencyIdentity code={currency.code} name /></SelectItem>)}
        {!currencies.length && <p role="status">{isPt ? "Nenhuma moeda encontrada." : "No matching currency."}</p>}
      </SelectContent>
    </Select>
  </div>;
}
