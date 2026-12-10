import { useEffect, useMemo, useRef, useState } from "react";
import { AreaSeries, CandlestickSeries, ColorType, LineSeries, createChart } from "lightweight-charts";
import { useTheme } from "@/contexts/useTheme";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { calculateSimpleMovingAverage, type SeriesPoint } from "@/utils/csvExport";

export interface OhlcChartBar {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

interface FinancialSeriesChartProps {
  title: string;
  points: SeriesPoint[];
  ohlcBars?: OhlcChartBar[];
  unit?: string;
  height?: number;
  smaWindow?: number;
  disableSma?: boolean;
  compactValues?: boolean;
  solid?: boolean;
  embedded?: boolean;
}

export function FinancialSeriesChart({
  title,
  points,
  ohlcBars,
  unit,
  height = 280,
  smaWindow = 7,
  disableSma = false,
  compactValues = false,
  solid = false,
  embedded = false,
}: FinancialSeriesChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const [showSma, setShowSma] = useState(false);

  const sortedPoints = useMemo(
    () =>
      [...points]
        .filter((p) => Number.isFinite(p.value) && Boolean(p.time))
        .sort((a, b) => a.time.localeCompare(b.time)),
    [points]
  );

  const smaPoints = useMemo(
    () => (showSma ? calculateSimpleMovingAverage(sortedPoints, smaWindow) : []),
    [showSma, sortedPoints, smaWindow]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;
    if (sortedPoints.length === 0 && (!ohlcBars || ohlcBars.length === 0)) return;

    // jsdom test environment lacks matchMedia and canvas 2D context; skip chart mount safely
    if (typeof window.matchMedia !== "function") return;
    const testCanvas = document.createElement("canvas");
    if (!testCanvas.getContext?.("2d")) return;

    let chart: ReturnType<typeof createChart> | null = null;
    try {
      const isDark = theme === "dark";
      chart = createChart(el, {
        width: el.clientWidth || 640,
        height,
        layout: {
          attributionLogo: !embedded,
          background: { type: ColorType.Solid, color: "transparent" },
          textColor: isDark ? "#cbd5e1" : "#334155",
        },
        grid: {
          vertLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
          horzLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
        },
        localization: compactValues ? { locale: language, priceFormatter: (value: number) => new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 2 }).format(value) } : undefined,
        rightPriceScale: { borderVisible: false, ...(embedded ? { scaleMargins: { top: 0.22, bottom: 0.18 } } : {}) },
        timeScale: { borderVisible: false },
      });

      if (ohlcBars && ohlcBars.length > 0) {
        const candleSeries = chart.addSeries(CandlestickSeries, {
          upColor: "#10b981",
          downColor: "#ef4444",
          borderVisible: false,
          wickUpColor: "#10b981",
          wickDownColor: "#ef4444",
        });
        candleSeries.setData(ohlcBars);
      } else {
        const areaSeries = chart.addSeries(AreaSeries, {
          lineColor: compactValues || solid ? "#DDA94D" : "#6366f1",
          topColor: solid ? "rgba(197, 138, 36, 0.15)" : "rgba(99, 102, 241, 0.35)",
          bottomColor: solid ? "rgba(197, 138, 36, 0.01)" : "rgba(99, 102, 241, 0.02)",
          lineWidth: 2,
          // The main card already shows the last compact value; avoid a duplicate badge over the short axis.
          ...(embedded ? { priceLineVisible: false, lastValueVisible: !compactValues } : {}),
        });
        areaSeries.setData(sortedPoints);

        if (showSma && smaPoints.length > 0) {
          const smaSeries = chart.addSeries(LineSeries, {
            color: "#f59e0b",
            lineWidth: 2,
          });
          smaSeries.setData(smaPoints);
        }
      }

      if (solid && sortedPoints.length > 1) {
        // Leave native chart space for complete date labels at both edges.
        const margin = Math.max(1, sortedPoints.length / 12);
        chart.timeScale().setVisibleLogicalRange({ from: -margin, to: sortedPoints.length - 1 + margin });
      } else chart.timeScale().fitContent();

      const observer =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver((entries) => {
              const width = entries[0]?.contentRect.width;
              if (width && chart) {
                chart.applyOptions({ width: Math.floor(width) });
              }
            })
          : null;
      observer?.observe(el);

      return () => {
        observer?.disconnect();
        chart?.remove();
      };
    } catch {
      return undefined;
    }
  }, [theme, sortedPoints, ohlcBars, height, showSma, smaPoints, compactValues, language, solid, embedded]);

  return (
    <div className={embedded ? "observatory-embedded-chart" : solid ? "min-w-0 rounded-xl border border-border bg-card p-3" : "rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur-md"}>
      {!embedded && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {unit && <p className="text-xs text-muted-foreground">{unit}</p>}
        </div>
        {!disableSma && !ohlcBars && sortedPoints.length >= smaWindow && (
          <button
            type="button"
            onClick={() => setShowSma((prev) => !prev)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              showSma
                ? "border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-400"
                : "border-border/60 bg-background/60 text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.smaToggle} ({smaWindow})
          </button>
        )}
      </div>}
      <div
        ref={containerRef}
        className="financial-chart-plot w-full"
        style={{ minHeight: `${height}px` }}
        aria-label={title}
      />
      <p className={`${embedded ? "mt-0" : "mt-2"} text-right text-[11px] text-muted-foreground`}>
        {embedded ? <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Charts powered by TradingView Lightweight Charts™ (Apache 2.0)</a> : "Charts powered by TradingView Lightweight Charts™ (Apache 2.0)"}
      </p>
    </div>
  );
}
