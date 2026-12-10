import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { FlagImage } from "@/components/currency/FlagImage";
import type { ObservatoryCountry } from "@/types/platform";
import { countryName } from "./observatoryFormat";

interface Props {
  countries: ObservatoryCountry[]; selected?: string; language: string; disabled: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>; onSelect: (iso3: string) => void;
}
const searchable = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();

/** Local catalogue combobox: one transient top-layer menu, no provider search. */
export function CountrySelector({ countries, selected, language, disabled, triggerRef, onSelect }: Props) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [active, setActive] = useState(0);
  const [visibleFlags, setVisibleFlags] = useState<Set<string>>(() => new Set());
  const [position, setPosition] = useState({ left: 0, top: 0, width: 300, maxHeight: 320 });
  const list = useRef<HTMLDivElement>(null), popup = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), id = useId();
  const isPt = language === "pt-BR", label = isPt ? "Explorar país ou território" : "Explore a country or territory";
  const sorted = useMemo(() => [...countries].sort((a, b) => countryName(a, language).localeCompare(countryName(b, language), language)), [countries, language]);
  const options = useMemo(() => { const needle = searchable(query); return sorted.filter(c => searchable(`${countryName(c, language)} ${c.iso3} ${c.iso2}`).includes(needle)); }, [sorted, language, query]);
  const current = countries.find(c => c.iso3 === selected);
  const dismiss = (focus = false) => { setOpen(false); if (focus) triggerRef.current?.focus({ preventScroll: true }); };
  const choose = (iso3: string) => { dismiss(true); onSelect(iso3); };
  useLayoutEffect(() => {
    if (!open || !popup.current || !triggerRef.current) return;
    const box = triggerRef.current.getBoundingClientRect(), width = Math.min(320, window.innerWidth - 24);
    const below = window.innerHeight - box.bottom - 16, above = box.top - 16;
    const height = Math.min(360, Math.max(below, above));
    setPosition({ left: Math.max(12, Math.min(box.left, window.innerWidth - width - 12)), top: below >= Math.min(300, above) ? box.bottom + 6 : Math.max(12, box.top - height - 6), width, maxHeight: height });
    popup.current.showPopover?.(); input.current?.focus({ preventScroll: true });
  }, [open, triggerRef]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { const target = event.target as Node; if (!popup.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); setOpen(false); triggerRef.current?.focus({ preventScroll: true }); } };
    const layout = (event: Event) => { if (!popup.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    window.addEventListener("resize", layout); window.addEventListener("scroll", layout, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); window.removeEventListener("resize", layout); window.removeEventListener("scroll", layout, true); };
  }, [open, triggerRef]);
  useEffect(() => {
    if (!open) return;
    const option = document.getElementById(`${id}-${active}`), list = option?.parentElement;
    if (!option || !list) return;
    const item = option.getBoundingClientRect(), area = list.getBoundingClientRect();
    // Scroll only the option list. scrollIntoView can scroll the page behind a
    // top-layer popover, dismissing it or moving the observatory unexpectedly.
    if (item.top < area.top) list.scrollTop -= area.top - item.top;
    else if (item.bottom > area.bottom) list.scrollTop += item.bottom - area.bottom;
  }, [open, active, id, query]);
  useEffect(() => {
    if (!open || !list.current) return;
    // Browser image lazy-loading prefetches beyond an overflow popup. Mount SVG
    // images only near its viewport, keeping every textual option accessible.
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).map(entry => (entry.target as HTMLElement).dataset.iso3!);
      if (!visible.length) return;
      setVisibleFlags(previous => visible.every(iso => previous.has(iso)) ? previous : new Set([...previous, ...visible]));
    }, { root: list.current, rootMargin: "48px" });
    list.current.querySelectorAll("[data-iso3]").forEach(option => observer.observe(option));
    return () => observer.disconnect();
  }, [open, options]);
  const show = () => { setVisibleFlags(new Set()); setQuery(""); setActive(Math.max(0, sorted.findIndex(c => c.iso3 === selected))); setOpen(true); };
  return <div className="observatory-field">
    <label id={`${id}-label`}>{label}</label>
    <button ref={triggerRef} type="button" className="observatory-select-trigger" role="combobox" aria-labelledby={`${id}-label`} aria-expanded={open} aria-controls={`${id}-list`} aria-haspopup="listbox" disabled={disabled} onClick={() => open ? dismiss() : show()} onKeyDown={event => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); show(); } }}>
      {current && <FlagImage countryCode={current.iso2} original decorative />}<span>{current ? countryName(current, language) : isPt ? "Buscar país ou território" : "Find country or territory"}</span><ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={popup} popover={typeof HTMLElement.prototype.showPopover === "function" ? "manual" : undefined} className="observatory-country-menu" style={position}>
      <div className="observatory-country-search"><Search size={15} aria-hidden="true" /><input ref={input} value={query} role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-activedescendant={options[active] ? `${id}-${active}` : undefined} aria-label={isPt ? "Pesquisar país ou território" : "Search country or territory"} placeholder={isPt ? "Nome ou código ISO…" : "Name or ISO code…"} onChange={event => { setQuery(event.target.value); setActive(0); }} onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(0, Math.min(options.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))); }
        else if (event.key === "Home" || event.key === "End") { event.preventDefault(); setActive(event.key === "Home" ? 0 : options.length - 1); }
        else if (event.key === "Enter" && options[active]) { event.preventDefault(); choose(options[active].iso3); }
        else if (event.key === "Tab") dismiss();
      }} /></div>
      <div ref={list} id={`${id}-list`} role="listbox" aria-label={label} className="observatory-country-options">
        {options.map((country, index) => <button id={`${id}-${index}`} key={country.iso3} data-iso3={country.iso3} type="button" role="option" tabIndex={-1} aria-selected={selected === country.iso3} data-active={index === active} onPointerMove={() => setActive(index)} onClick={() => choose(country.iso3)}>{typeof IntersectionObserver === "undefined" || visibleFlags.has(country.iso3) ? <FlagImage countryCode={country.iso2} original decorative rasterize /> : <span className="observatory-flag-placeholder" aria-hidden="true" />}<span>{countryName(country, language)}<small>{country.iso3}</small></span>{selected === country.iso3 && <Check size={15} aria-hidden="true" />}</button>)}
        {!options.length && <p role="status">{isPt ? "Nenhum território encontrado." : "No matching territory."}</p>}
      </div>
    </div>, document.body)}
  </div>;
}
