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

    return () => {
      el.innerHTML = "";
    };
  }, [containerRef, scriptSrc, serialized]);
}

export function TradingViewTickerTape() {
  const ref = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const { language } = useLanguage();

  useTradingViewScript(
    ref,
    "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js",
    {
      symbols: [
        { proName: "BMFBOVESPA:IBOV", title: "Ibovespa" },
        { proName: "FOREXCOM:SPXUSD", title: "S&P 500" },
        { proName: "FOREXCOM:NSXUSD", title: "Nasdaq 100" },
        { proName: "FOREXCOM:DJI", title: "Dow Jones" },
        { proName: "FX_IDC:USDBRL", title: "USD/BRL" },
        { proName: "BITSTAMP:BTCUSD", title: "Bitcoin" },
      ],
      showSymbolLogo: true,
      isTransparent: true,
      displayMode: "adaptive",
      colorTheme: theme === "dark" ? "dark" : "light",
      locale: language === "pt-BR" ? "br" : "en",
    }
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/60 p-2 backdrop-blur-md">
      <div ref={ref} className="tradingview-widget-container" />
      <p className="mt-1 px-2 text-right text-[10px] text-muted-foreground">
        Market data widget provided by TradingView (display-only, delayed/indicative per exchange rules)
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

  useTradingViewScript(
    ref,
    "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js",
    {
      autosize: false,
      width: "100%",
      height,
      symbol,
      interval: "D",
      timezone: "America/Sao_Paulo",
      theme: theme === "dark" ? "dark" : "light",
      style: "1",
      locale: language === "pt-BR" ? "br" : "en",
      allow_symbol_change: true,
      calendar: false,
      support_host: "https://www.tradingview.com",
    }
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/60 p-3 backdrop-blur-md">
      <div ref={ref} className="tradingview-widget-container" style={{ minHeight: `${height}px` }} />
      <p className="mt-1.5 text-right text-[10px] text-muted-foreground">
        Interactive chart widget powered by TradingView · Display-only (not persisted in Aurora DB/Redis)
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

  const tabMap = {
    "br-equities": [
      {
        title: language === "pt-BR" ? "Ações B3" : "Brazil B3 Equities",
        symbols: [
          { s: "BMFBOVESPA:PETR4", d: "Petrobras PN" },
          { s: "BMFBOVESPA:VALE3", d: "Vale ON" },
          { s: "BMFBOVESPA:ITUB4", d: "Itaú Unibanco PN" },
          { s: "BMFBOVESPA:BBDC4", d: "Bradesco PN" },
          { s: "BMFBOVESPA:WEGE3", d: "WEG ON" },
          { s: "BMFBOVESPA:BBAS3", d: "Banco do Brasil ON" },
          { s: "BMFBOVESPA:B3SA3", d: "B3 ON" },
        ],
      },
    ],
    "global-equities": [
      {
        title: language === "pt-BR" ? "Ações EUA" : "US Equities",
        symbols: [
          { s: "NASDAQ:AAPL", d: "Apple" },
          { s: "NASDAQ:MSFT", d: "Microsoft" },
          { s: "NASDAQ:NVDA", d: "NVIDIA" },
          { s: "NASDAQ:AMZN", d: "Amazon" },
          { s: "NASDAQ:GOOGL", d: "Alphabet" },
          { s: "NASDAQ:META", d: "Meta" },
          { s: "NYSE:JPM", d: "JPMorgan Chase" },
        ],
      },
    ],
    indices: [
      {
        title: language === "pt-BR" ? "Índices Globais" : "Global Indices",
        symbols: [
          { s: "BMFBOVESPA:IBOV", d: "Ibovespa" },
          { s: "FOREXCOM:SPXUSD", d: "S&P 500" },
          { s: "FOREXCOM:NSXUSD", d: "Nasdaq 100" },
          { s: "FOREXCOM:DJI", d: "Dow Jones" },
          { s: "INDEX:NKY", d: "Nikkei 225" },
          { s: "INDEX:DEU40", d: "DAX 40" },
          { s: "FOREXCOM:UKXGBP", d: "FTSE 100" },
        ],
      },
    ],
    crypto: [
      {
        title: language === "pt-BR" ? "Criptomoedas" : "Cryptocurrencies",
        symbols: [
          { s: "BINANCE:BTCUSDT", d: "Bitcoin" },
          { s: "BINANCE:ETHUSDT", d: "Ethereum" },
          { s: "BINANCE:SOLUSDT", d: "Solana" },
          { s: "BINANCE:BNBUSDT", d: "BNB" },
          { s: "BINANCE:XRPUSDT", d: "XRP" },
          { s: "BINANCE:ADAUSDT", d: "Cardano" },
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
      locale: language === "pt-BR" ? "br" : "en",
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
        Official TradingView Widget · Display-only under TradingView terms (no scraping, no persistence, no CSV export)
      </p>
    </div>
  );
}
