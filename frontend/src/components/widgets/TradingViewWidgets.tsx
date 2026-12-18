import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { useLanguage } from "@/contexts/useLanguage";
import { useTheme } from "@/contexts/useTheme";

function useTradingViewScript(
  containerRef: React.RefObject<HTMLDivElement | null>,
  scriptSrc: string,
  config: Record<string, unknown>,
  isolatedTitle?: string,
  enabled = true,
  immediate = false,
  onState?: (state: "loading" | "ready" | "unavailable") => void
) {
  const serialized = JSON.stringify(config);

  useEffect(() => {
    const el = containerRef.current;
    if (!enabled || !el || typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    let cancelled = false;
    let idleHandle: number | null = null;
    let observer: IntersectionObserver | null = null;
    let scriptPending = false;
    let pendingHost: HTMLDivElement | null = null;
    let embedDocument: HTMLIFrameElement | null = null;
    let embedResize: ResizeObserver | null = null;
    let embedResizeFrame = 0;
    let frameObserver: MutationObserver | null = null;
    let observedFrame: HTMLIFrameElement | null = null;
    const frameReady = () => { if (!cancelled) onState?.("ready"); };
    const frameError = () => { if (!cancelled) onState?.("unavailable"); };

    const mountScript = () => {
      if (cancelled) return;
      el.dataset.widgetState = "loading";
      onState?.("loading");
      el.dataset.widgetStart = String(performance.now());
      el.innerHTML = "";
      let host = el, owner = el.ownerDocument;
      if (isolatedTitle) {
        // The official loader retains window listeners after unmount. Give it
        // an owned document so removing the frame releases its entire realm.
        const frame = owner.createElement("iframe");
        frame.title = isolatedTitle;
        frame.style.cssText = "display:block;width:100%;height:0;border:0";
        el.appendChild(frame); embedDocument = frame;
        owner = frame.contentDocument!;
        owner.body.style.margin = "0";
        host = owner.createElement("div"); host.className = el.className;
        owner.body.appendChild(host);
        embedResize = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
          // Batch a size change outside ResizeObserver delivery (WebKit). This
          // schedules only on resize; it is not an animation/render loop.
          cancelAnimationFrame(embedResizeFrame);
          embedResizeFrame = requestAnimationFrame(() => {
            embedResizeFrame = 0;
            if (cancelled) return;
            const height = `${Math.ceil(host.getBoundingClientRect().height)}px`;
            if (frame.style.height !== height) frame.style.height = height;
          });
        }) : null;
        embedResize?.observe(host);
      }
      const widgetDiv = owner.createElement("div");
      widgetDiv.className = "tradingview-widget-container__widget";
      host.appendChild(widgetDiv);

      if (onState) {
        // Observe before loading the SDK: a cached frame may load before script.onload.
        frameObserver = new MutationObserver(() => {
          const frame = host.querySelector("iframe");
          if (!frame || frame === observedFrame) return;
          observedFrame?.removeEventListener("load", frameReady);
          observedFrame?.removeEventListener("error", frameError);
          observedFrame = frame;
          frame.addEventListener("load", frameReady, { once: true });
          frame.addEventListener("error", frameError, { once: true });
        });
        frameObserver.observe(host, { childList: true, subtree: true });
      }
      const script = owner.createElement("script");
      script.src = scriptSrc;
      script.type = "text/javascript";
      script.async = true;
      script.innerHTML = serialized;
      scriptPending = true;
      const finish = (event: Event) => {
        if (event.type === "error") frameError();
        scriptPending = false;
        const native = host.querySelector("iframe");
        native?.addEventListener("load", () => { if (!cancelled) { el.dataset.widgetState = "ready"; el.dataset.widgetLoaded = String(performance.now()); } }, { once: true });
        pendingHost?.replaceChildren(); pendingHost = null;
      };
      script.addEventListener("load", finish, { once: true });
      script.addEventListener("error", finish, { once: true });
      host.appendChild(script);
    };

    const scheduleMount = () => {
      if (immediate) { mountScript(); return; }
      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(mountScript, { timeout: 600 });
      } else {
        idleHandle = window.setTimeout(mountScript, 100);
      }
    };

    if (immediate) scheduleMount();
    else if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            observer = null;
            scheduleMount();
          }
        },
        { rootMargin: "200px" }
      );
      observer.observe(el);
    } else {
      scheduleMount();
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      frameObserver?.disconnect();
      observedFrame?.removeEventListener("load", frameReady);
      observedFrame?.removeEventListener("error", frameError);
      embedResize?.disconnect();
      cancelAnimationFrame(embedResizeFrame);

      if (idleHandle !== null) {
        if (typeof window.cancelIdleCallback === "function") {
          window.cancelIdleCallback(idleHandle);
        } else {
          window.clearTimeout(idleHandle);
        }
      }
      if (embedDocument) {
        // A discarded document also cancels a late script safely; the default
        // detached-host safeguard below remains for the other official widgets.
        embedDocument.remove();
      } else if (scriptPending) {
        // Removing a downloading script does not cancel its execution. Keep its
        // wrapper intact but detached until load/error: the official embed replaces
        // its own parent. A detached host cannot create an active financial iframe.
        pendingHost = document.createElement("div");
        pendingHost.className = el.className;
        pendingHost.append(...Array.from(el.childNodes));
      } else el.replaceChildren();
    };
  }, [containerRef, scriptSrc, serialized, isolatedTitle, enabled, immediate, onState]);
}

export function TradingViewTickerTape({ fitContent = false, ready = true }: { fitContent?: boolean; ready?: boolean } = {}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const { language } = useLanguage();
  const isPt = language === "pt-BR";

  useEffect(() => {
    if (!fitContent) return;
    const hints = [
      ["preconnect", "https://s3.tradingview.com"],
      ["preconnect", "https://www.tradingview-widget.com"],
      ["preload", "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js"],
    ].map(([rel, href]) => { const link = document.createElement("link"); link.rel = rel; link.href = href; if (rel === "preload") link.as = "script"; document.head.append(link); return link; });
    return () => hints.forEach(link => link.remove());
  }, [fitContent]);
  useTradingViewScript(
    ref,
    "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js",
    {
      symbols: [
        { proName: "BMFBOVESPA:IBOV", title: "Ibovespa (B3)" },
        { proName: "FOREXCOM:SPX500", title: "S&P 500 (Ref. CFD)" },
        { proName: "FOREXCOM:NSXUSD", title: "Nasdaq 100 (Ref. CFD)" },
        { proName: "FOREXCOM:DJI", title: "Dow Jones (Ref. CFD)" },
        { proName: "FX_IDC:USDBRL", title: "USD/BRL (Indicativo)" },
        { proName: "BITSTAMP:BTCUSD", title: "BTC/USD (Bitstamp)" },
      ],
      showSymbolLogo: true,
      isTransparent: false,
      displayMode: "adaptive",
      colorTheme: theme === "dark" ? "dark" : "light",
      locale: isPt ? "br" : "en",
    },
    fitContent ? isPt ? "Cotações oficiais TradingView" : "Official TradingView quotes" : undefined,
    ready, fitContent
  );

  return (
    <div className="market-ticker">
      <div className="market-ticker-frame">{fitContent && <span className="observatory-ticker-loading" role="status">{isPt ? "Carregando cotações oficiais…" : "Loading official quotes…"}</span>}<div ref={ref} className={`tradingview-widget-container${fitContent ? "" : " h-[78px] overflow-hidden"}`} /></div>
      <p className="market-ticker-disclaimer">
        <Info size={14} aria-hidden="true" /><span>
        {isPt
          ? "Widget oficial TradingView (somente exibição, cotações atrasadas/indicativas; SPXUSD/NSXUSD/DJI são referências CFD FOREXCOM)"
          : "Official TradingView widget (display-only, delayed/indicative; SPXUSD/NSXUSD/DJI are FOREXCOM CFD references)"}
        </span>
      </p>
    </div>
  );
}

export function TradingViewAdvancedChart({
  symbol,
  height = 420,
  isolated = false,
  embedded = false,
  unavailable = false,
  marketName,
  marketKind,
  marketProvider,
}: {
  symbol: string;
  height?: number;
  solid?: boolean;
  isolated?: boolean;
  embedded?: boolean;
  unavailable?: boolean;
  marketName?: string;
  marketKind?: "index" | "cfd";
  marketProvider?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const { theme } = useTheme();
  const { language } = useLanguage();
  const isPt = language === "pt-BR";

  const validSymbol = !!symbol && (!embedded || /^[A-Z0-9_]+:[A-Z0-9_.!]+$/.test(symbol));
  const blocked = unavailable || !validSymbol;
  useTradingViewScript(
    ref,
    "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js",
    {
      autosize: false,
      width: "100%",
      height,
      symbol,
      interval: "D",
      timezone: isPt ? "America/Sao_Paulo" : "Etc/UTC",
      theme: theme === "dark" ? "dark" : "light",
      backgroundColor: theme === "dark" ? "#101826" : "#FFFFFF",
      gridColor: theme === "dark" ? "rgba(148, 163, 184, 0.12)" : "rgba(15, 23, 42, 0.08)",
      style: "1",
      locale: isPt ? "br" : "en",
      allow_symbol_change: !embedded,
      calendar: false,
      support_host: "https://www.tradingview.com",
    },
    isolated ? isPt ? "Gráfico oficial TradingView" : "Official TradingView chart" : undefined,
    !blocked, false, embedded ? setState : undefined
  );

  return (
    <div data-symbol={symbol} className={embedded ? "observatory-embedded-chart observatory-market-embed" : "financial-surface widget-surface"}>
      {embedded && (state !== "ready" || blocked) && <p className="observatory-widget-state" role="status">{blocked ? marketName ? isPt ? `${marketName}: indisponível para incorporação no TradingView.` : `${marketName}: embedding unavailable on TradingView.` : isPt ? "Índice verificado indisponível para esta economia." : "No verified index available for this economy." : state === "unavailable" ? isPt ? "Gráfico temporariamente indisponível." : "Chart temporarily unavailable." : isPt ? "Carregando gráfico oficial…" : "Loading official chart…"}</p>}
      <div ref={ref} className="tradingview-widget-container" style={{ minHeight: `${height}px` }} />
      <p className={`${embedded ? "mt-2.5" : "mt-1.5"} text-right text-[10px] text-muted-foreground`}>
        {embedded ? `TradingView${marketName ? ` · ${marketName}` : ""}${marketKind === "cfd" ? ` · ${isPt ? "Referência CFD" : "CFD reference"}${marketProvider ? ` (${marketProvider})` : ""}` : ""} · ${isPt ? "Somente exibição" : "Display-only"}` : isPt
          ? "Gráfico interativo TradingView · Somente exibição (independente do painel ao lado; sem persistência em BD/Redis)"
          : "Interactive TradingView chart · Display-only (independent from overview widget; not persisted in DB/Redis)"}
      </p>
    </div>
  );
}

export function TradingViewMarketOverview({
  category,
}: {
  category: "br-equities" | "global-equities" | "indices" | "crypto";
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const { language } = useLanguage();
  const isPt = language === "pt-BR";

  const tabMap = {
    "br-equities": [
      {
        title: isPt ? "Ações B3" : "Brazil B3 Equities",
        symbols: [
          { s: "BMFBOVESPA:PETR4", d: "Petrobras PN (B3)" },
          { s: "BMFBOVESPA:VALE3", d: "Vale ON (B3)" },
          { s: "BMFBOVESPA:ITUB4", d: "Itaú Unibanco PN (B3)" },
          { s: "BMFBOVESPA:BBDC4", d: "Bradesco PN (B3)" },
          { s: "BMFBOVESPA:WEGE3", d: "WEG ON (B3)" },
          { s: "BMFBOVESPA:BBAS3", d: "Banco do Brasil ON (B3)" },
          { s: "BMFBOVESPA:B3SA3", d: "B3 ON (B3)" },
        ],
      },
    ],
    "global-equities": [
      {
        title: isPt ? "EUA (NYSE/Nasdaq)" : "US (NYSE/Nasdaq)",
        symbols: [
          { s: "NASDAQ:AAPL", d: "Apple (USD)" },
          { s: "NASDAQ:MSFT", d: "Microsoft (USD)" },
          { s: "NASDAQ:NVDA", d: "NVIDIA (USD)" },
          { s: "NASDAQ:AMZN", d: "Amazon (USD)" },
          { s: "NASDAQ:GOOGL", d: "Alphabet (USD)" },
          { s: "NASDAQ:META", d: "Meta (USD)" },
          { s: "NYSE:JPM", d: "JPMorgan Chase (USD)" },
        ],
      },
      {
        title: isPt ? "Europa" : "Europe",
        symbols: [
          { s: "EURONEXT:ASML", d: "ASML (EUR)" },
          { s: "XETR:SAP", d: "SAP (EUR)" },
          { s: "EURONEXT:MC", d: "LVMH (EUR)" },
          { s: "LSE:SHEL", d: "Shell (GBP)" },
          { s: "LSE:AZN", d: "AstraZeneca (GBP)" },
          { s: "SIX:NESN", d: "Nestlé (CHF)" },
        ],
      },
      {
        title: isPt ? "Ásia (ADRs / Bolsas)" : "Asia (ADRs / Exchanges)",
        symbols: [
          { s: "NYSE:TSM", d: "TSMC ADR (USD)" },
          { s: "NYSE:TM", d: "Toyota Motor ADR (USD)" },
          { s: "NYSE:SONY", d: "Sony Group ADR (USD)" },
          { s: "NYSE:BABA", d: "Alibaba ADR (USD)" },
          { s: "HKEX:700", d: "Tencent (HKD)" },
        ],
      },
    ],
    indices: [
      {
        title: isPt ? "Índices Oficiais" : "Official Indices",
        symbols: [
          { s: "BMFBOVESPA:IBOV", d: "Ibovespa (B3 — Oficial)" },
          { s: "INDEX:NKY", d: "Nikkei 225 (Tóquio)" },
          { s: "INDEX:DEU40", d: "DAX 40 (Alemanha)" },
          { s: "INDEX:CAC40", d: "CAC 40 (França)" },
        ],
      },
      {
        title: isPt ? "Referências Indicativas (CFD)" : "Indicative References (CFD)",
        symbols: [
          { s: "FOREXCOM:SPX500", d: "S&P 500 (Ref. CFD FOREXCOM)" },
          { s: "FOREXCOM:NSXUSD", d: "Nasdaq 100 (Ref. CFD FOREXCOM)" },
          { s: "FOREXCOM:DJI", d: "Dow Jones (Ref. CFD FOREXCOM)" },
          { s: "FOREXCOM:UKXGBP", d: "FTSE 100 (Ref. CFD FOREXCOM)" },
        ],
      },
    ],
    crypto: [
      {
        title: isPt ? "Pares USDT (Binance)" : "USDT Pairs (Binance)",
        symbols: [
          { s: "BINANCE:BTCUSDT", d: "Bitcoin (BTC/USDT — Binance)" },
          { s: "BINANCE:ETHUSDT", d: "Ethereum (ETH/USDT — Binance)" },
          { s: "BINANCE:SOLUSDT", d: "Solana (SOL/USDT — Binance)" },
          { s: "BINANCE:BNBUSDT", d: "BNB (BNB/USDT — Binance)" },
          { s: "BINANCE:XRPUSDT", d: "XRP (XRP/USDT — Binance)" },
          { s: "BINANCE:ADAUSDT", d: "Cardano (ADA/USDT — Binance)" },
        ],
      },
    ],
  };

  useTradingViewScript(
    ref,
    "https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js",
    {
      colorTheme: theme === "dark" ? "dark" : "light",
      dateRange: "3M",
      showChart: true,
      locale: isPt ? "br" : "en",
      width: "100%",
      height: 440,
      isTransparent: false,
      plotLineColorGrowing: "#007F73",
      plotLineColorFalling: "#E57669",
      showSymbolLogo: true,
      tabs: tabMap[category],
    }
  );

  return (
    <div className="financial-surface widget-surface">
      <div ref={ref} className="tradingview-widget-container" style={{ minHeight: "440px" }} />
      <p className="mt-1.5 text-right text-[10px] text-muted-foreground">
        {isPt
          ? "Widget oficial TradingView · Somente exibição conforme Termos TradingView (sem scraping, sem persistência, sem exportação CSV)"
          : "Official TradingView Widget · Display-only under TradingView terms (no scraping, no persistence, no CSV export)"}
      </p>
    </div>
  );
}
