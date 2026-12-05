import { useEffect, useRef } from "react";
import { useLanguage } from "@/contexts/useLanguage";
import { useTheme } from "@/contexts/useTheme";

function useTradingViewScript(
  containerRef: React.RefObject<HTMLDivElement | null>,
  scriptSrc: string,
  config: Record<string, unknown>
) {
  const serialized = JSON.stringify(config);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    let cancelled = false;
    let idleHandle: number | null = null;
    let observer: IntersectionObserver | null = null;

    const mountScript = () => {
      if (cancelled) return;
      el.innerHTML = "";
      const widgetDiv = document.createElement("div");
      widgetDiv.className = "tradingview-widget-container__widget";
      el.appendChild(widgetDiv);

      const script = document.createElement("script");
      script.src = scriptSrc;
      script.type = "text/javascript";
      script.async = true;
      script.innerHTML = serialized;
      el.appendChild(script);
    };

    const scheduleMount = () => {
      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(mountScript, { timeout: 600 });
      } else {
        idleHandle = window.setTimeout(mountScript, 100);
      }
    };

    if (typeof IntersectionObserver === "function") {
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
      if (idleHandle !== null) {
        if (typeof window.cancelIdleCallback === "function") {
          window.cancelIdleCallback(idleHandle);
        } else {
          window.clearTimeout(idleHandle);
        }
      }
      el.innerHTML = "";
    };
  }, [containerRef, scriptSrc, serialized]);
}

export function TradingViewTickerTape() {
  const ref = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const { language } = useLanguage();
  const isPt = language === "pt-BR";

  useTradingViewScript(
    ref,
    "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js",
    {
      symbols: [
        { proName: "BMFBOVESPA:IBOV", title: "Ibovespa (B3)" },
        { proName: "FOREXCOM:SPXUSD", title: "S&P 500 (Ref. CFD)" },
        { proName: "FOREXCOM:NSXUSD", title: "Nasdaq 100 (Ref. CFD)" },
        { proName: "FOREXCOM:DJI", title: "Dow Jones (Ref. CFD)" },
        { proName: "FX_IDC:USDBRL", title: "USD/BRL (Indicativo)" },
        { proName: "BITSTAMP:BTCUSD", title: "BTC/USD (Bitstamp)" },
      ],
      showSymbolLogo: true,
      isTransparent: true,
      displayMode: "adaptive",
      colorTheme: theme === "dark" ? "dark" : "light",
      locale: isPt ? "br" : "en",
    }
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/60 p-2 backdrop-blur-md">
      <div ref={ref} className="tradingview-widget-container h-[78px] overflow-hidden" />
      <p className="mt-1 px-2 text-right text-[10px] text-muted-foreground">
        {isPt
          ? "Widget oficial TradingView (somente exibição, cotações atrasadas/indicativas; SPXUSD/NSXUSD/DJI são referências CFD FOREXCOM)"
          : "Official TradingView widget (display-only, delayed/indicative; SPXUSD/NSXUSD/DJI are FOREXCOM CFD references)"}
      </p>
    </div>
  );
}

export function TradingViewAdvancedChart({
  symbol,
  height = 420,
}: {
  symbol: string;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const { language } = useLanguage();
  const isPt = language === "pt-BR";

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
      style: "1",
      locale: isPt ? "br" : "en",
      allow_symbol_change: true,
      calendar: false,
      support_host: "https://www.tradingview.com",
    }
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/60 p-3 backdrop-blur-md">
      <div ref={ref} className="tradingview-widget-container" style={{ minHeight: `${height}px` }} />
      <p className="mt-1.5 text-right text-[10px] text-muted-foreground">
        {isPt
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
          { s: "FOREXCOM:SPXUSD", d: "S&P 500 (Ref. CFD FOREXCOM)" },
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
      isTransparent: true,
      showSymbolLogo: true,
      tabs: tabMap[category],
    }
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/60 p-3 backdrop-blur-md">
      <div ref={ref} className="tradingview-widget-container" style={{ minHeight: "440px" }} />
      <p className="mt-1.5 text-right text-[10px] text-muted-foreground">
        {isPt
          ? "Widget oficial TradingView · Somente exibição conforme Termos TradingView (sem scraping, sem persistência, sem exportação CSV)"
          : "Official TradingView Widget · Display-only under TradingView terms (no scraping, no persistence, no CSV export)"}
      </p>
    </div>
  );
}
