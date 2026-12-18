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
  lineColor?: string;
  smaColor?: string;
  initialSma?: boolean;
  pricePrecision?: number;
  seriesLabel?: string;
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
  lineColor,
  smaColor,
  initialSma = false,
  pricePrecision,
  seriesLabel,
}: FinancialSeriesChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const [showSma, setShowSma] = useState(initialSma);

  const sortedPoints = useMemo(() => {
    const byTime = new Map<string, SeriesPoint>();
    for (const p of points) {
      if (Number.isFinite(p.value) && Boolean(p.time)) {
        byTime.set(p.time, p);
      }
    }
    return [...byTime.values()].sort((a, b) => a.time.localeCompare(b.time));
  }, [points]);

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
      const tokens = getComputedStyle(el);
      const primary = tokens.getPropertyValue("--chart-1").trim() || "#efbd65";
      const secondary = tokens.getPropertyValue("--chart-2").trim() || "#539eff";
      chart = createChart(el, {
        width: el.clientWidth || 640,
        height,
        layout: {
          attributionLogo: !embedded,
          background: { type: ColorType.Solid, color: "transparent" },
          textColor: tokens.getPropertyValue("--muted-foreground").trim() || (isDark ? "#a3b2c4" : "#586c83"),
          fontFamily: "Inter, system-ui, sans-serif",
        },
        grid: {
          vertLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
          horzLines: { color: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)" },
        },
        localization: {
          locale: language,
          priceFormatter: (value: number) =>
            compactValues
              ? new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 2 }).format(value)
              : new Intl.NumberFormat(language, {
                minimumFractionDigits: pricePrecision ?? 2,
                maximumFractionDigits: pricePrecision ?? 4,
              }).format(value),
          timeFormatter: (time: unknown) => {
            if (typeof time === "string" && /^\d{4}-\d{2}-\d{2}$/.test(time)) {
              return new Intl.DateTimeFormat(language, { dateStyle: "short", timeZone: "UTC" }).format(
                new Date(`${time}T00:00:00Z`)
              );
            }
            if (typeof time === "object" && time !== null && "year" in time && "month" in time && "day" in time) {
              const bd = time as { year: number; month: number; day: number };
              return new Intl.DateTimeFormat(language, { dateStyle: "short", timeZone: "UTC" }).format(
                new Date(Date.UTC(bd.year, bd.month - 1, bd.day))
              );
            }
            return String(time);
          },
        },
        rightPriceScale: { borderVisible: false, ...(embedded ? { scaleMargins: { top: 0.22, bottom: 0.18 } } : {}) },
        timeScale: { borderVisible: false, lockVisibleTimeRangeOnResize: true },
      });

      if (ohlcBars && ohlcBars.length > 0) {
        const candleSeries = chart.addSeries(CandlestickSeries, {
          upColor: "#22c55e",
          downColor: "#ef4444",
          borderVisible: false,
          wickUpColor: "#22c55e",
          wickDownColor: "#ef4444",
        });
        candleSeries.setData(ohlcBars);
      } else {
        const areaSeries = chart.addSeries(AreaSeries, {
          ...(pricePrecision === undefined ? {} : { priceFormat: { type: "price" as const, precision: pricePrecision, minMove: 10 ** -pricePrecision } }),
          lineColor: lineColor ?? (compactValues ? secondary : primary),
          topColor: (lineColor ?? (compactValues ? secondary : primary)) + "38",
          bottomColor: "transparent",
          lineWidth: 2,
          // The main card already shows the last compact value; avoid a duplicate badge over the short axis.
          ...(embedded ? { priceLineVisible: false, lastValueVisible: !compactValues } : {}),
        });
        areaSeries.setData(sortedPoints);

        if (showSma && smaPoints.length > 0) {
          const smaSeries = chart.addSeries(LineSeries, {
            ...(pricePrecision === undefined ? {} : { priceFormat: { type: "price" as const, precision: pricePrecision, minMove: 10 ** -pricePrecision } }),
            color: smaColor ?? secondary,
            lineWidth: 2,
          });
          smaSeries.setData(smaPoints);
        }
      }

      const fitVisibleRange = () => {
        if (!chart) return;
        if (sortedPoints.length > 1 && (solid || !ohlcBars)) {
          // Leave native chart space for complete date labels at both edges.
          const margin = Math.max(0.12, sortedPoints.length / 18);
          chart.timeScale().setVisibleLogicalRange({ from: -margin, to: sortedPoints.length - 1 + margin });
        } else {
          chart.timeScale().fitContent();
        }
      };

      fitVisibleRange();
      const rafId = typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame(() => fitVisibleRange())
        : 0;

      const observer =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect.width;
            if (width && chart) {
              chart.applyOptions({ width: Math.floor(width) });
              fitVisibleRange();
            }
          })
          : null;
      observer?.observe(el);

      return () => {
        if (rafId && typeof window.cancelAnimationFrame === "function") {
          window.cancelAnimationFrame(rafId);
        }
        observer?.disconnect();
        chart?.remove();
      };
    } catch {
      return undefined;
    }
  }, [theme, sortedPoints, ohlcBars, height, showSma, smaPoints, compactValues, language, solid, embedded, lineColor, smaColor, pricePrecision]);

  const resolvedLineColor = lineColor ?? `var(--chart-${compactValues ? "2" : "1"})`;
  const resolvedSmaColor = smaColor ?? "var(--chart-2)";
  const resolvedSeriesLabel =
    seriesLabel ?? (language === "pt-BR" ? "Taxa de referência" : "Reference rate");
  const smaLegendLabel =
    language === "pt-BR" ? `Média móvel SMA (${smaWindow})` : `Moving average SMA (${smaWindow})`;

  return (
    <div className={embedded ? "observatory-embedded-chart" : "financial-chart"}>
      {!embedded && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {unit && <p className="text-xs text-muted-foreground">{unit}</p>}
        </div>
        {!disableSma && !ohlcBars && sortedPoints.length >= smaWindow && (
          <button
            type="button"
            onClick={() => setShowSma((prev) => !prev)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${showSma
                ? "border-warning/60 bg-warning/15 text-warning"
                : "border-border/60 bg-background/60 text-muted-foreground hover:text-foreground"
              }`}
          >
            {t.smaToggle} ({smaWindow})
          </button>
        )}
      </div>}
      {!embedded && !ohlcBars && sortedPoints.length > 0 && (
        <div
          className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
          role="list"
          aria-label={language === "pt-BR" ? "Legenda do gráfico" : "Chart legend"}
        >
          <span className="inline-flex items-center gap-1.5" role="listitem">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: resolvedLineColor }}
              aria-hidden="true"
            />
            <span className="font-medium text-foreground">{resolvedSeriesLabel}</span>
          </span>
          {!disableSma && showSma && smaPoints.length > 0 && (
            <span className="inline-flex items-center gap-1.5" role="listitem">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: resolvedSmaColor }}
                aria-hidden="true"
              />
              <span className="font-medium text-foreground">{smaLegendLabel}</span>
            </span>
          )}
        </div>
      )}
      <div
        ref={containerRef}
        className="financial-chart-plot w-full"
        style={{ minHeight: `${height}px` }}
        aria-label={title}
        role="img"
        aria-description={sortedPoints.length ? [sortedPoints[0], sortedPoints[sortedPoints.length - 1]].map(p => p.time + " · " + p.value.toLocaleString(language) + " " + (unit ?? "")).join(" → ") : undefined}
      />
      <p className={`${embedded ? "mt-0" : "mt-2"} text-right text-[11px] text-muted-foreground`}>
        {embedded ? <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Charts powered by TradingView Lightweight Charts™ (Apache 2.0)</a> : "Charts powered by TradingView Lightweight Charts™ (Apache 2.0)"}
      </p>
    </div>
  );
}
