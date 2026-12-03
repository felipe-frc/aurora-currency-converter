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
}

export function FinancialSeriesChart({
  title,
  points,
  ohlcBars,
  unit,
  height = 280,
  smaWindow = 7,
  disableSma = false,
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
          background: { type: ColorType.Solid, color: "transparent" },
          textColor: isDark ? "#cbd5e1" : "#334155",
        },
        grid: {
          vertLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
          horzLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
        },
        rightPriceScale: { borderVisible: false },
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
          lineColor: "#6366f1",
          topColor: "rgba(99, 102, 241, 0.35)",
          bottomColor: "rgba(99, 102, 241, 0.02)",
          lineWidth: 2,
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

      chart.timeScale().fitContent();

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
  }, [theme, sortedPoints, ohlcBars, height, showSma, smaPoints]);

  return (
    <div className="rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur-md">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
      </div>
      <div
        ref={containerRef}
        className="w-full"
        style={{ minHeight: `${height}px` }}
        aria-label={title}
      />
      <p className="mt-2 text-right text-[11px] text-muted-foreground">
        Charts powered by TradingView Lightweight Charts™ (Apache 2.0)
      </p>
    </div>
  );
}
