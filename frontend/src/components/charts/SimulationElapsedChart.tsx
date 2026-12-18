import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/contexts/useLanguage";
import type { EvolutionPoint } from "@/types/platform";
import { formatMoney } from "@/utils/financialFormatters";

interface SimulationElapsedChartProps {
  title: string;
  subtitle?: string;
  points: EvolutionPoint[];
  currency: string;
  height?: number;
}

/**
 * Deterministic financial simulation chart with a true elapsed-months X-axis (0, 1, 2, ..., N).
 * Eliminates artificial calendar dates and moving-average overlays on deterministic projections.
 */
export function SimulationElapsedChart({
  title,
  subtitle,
  points,
  currency,
  height = 280,
}: SimulationElapsedChartProps) {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const container = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(760);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const parsed = useMemo(
    () =>
      points
        .map((p) => ({
          month: p.month,
          contributed: Number(p.totalContributed),
          interest: Number(p.accumulatedInterest),
          balance: Number(p.balance),
        }))
        .filter((p) => Number.isFinite(p.balance) && Number.isFinite(p.contributed)),
    [points]
  );

  const hasSeries = parsed.length > 1;
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => setChartWidth(Math.max(300, Math.floor(element.clientWidth)));
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [hasSeries]);

  if (parsed.length < 2) {
    return null;
  }

  const width = chartWidth;
  const padLeft = 78;
  const padRight = 22;
  const padTop = 18;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxMonth = parsed[parsed.length - 1].month || 1;
  const maxVal = Math.max(...parsed.map((p) => Math.max(p.balance, p.contributed)), 1);
  const minVal = Math.min(...parsed.map((p) => Math.min(p.balance, p.contributed)), 0);
  const spanY = Math.max(maxVal - minVal, 1);

  const xOf = (month: number) => padLeft + (month / maxMonth) * plotW;
  const yOf = (val: number) => padTop + plotH - ((val - minVal) / spanY) * plotH;

  const balancePath = parsed
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.month).toFixed(1)},${yOf(p.balance).toFixed(1)}`)
    .join(" ");
  const areaPath = `${balancePath} L${xOf(maxMonth).toFixed(1)},${(padTop + plotH).toFixed(1)} L${xOf(0).toFixed(1)},${(padTop + plotH).toFixed(1)} Z`;

  const contributedPath = parsed
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.month).toFixed(1)},${yOf(p.contributed).toFixed(1)}`)
    .join(" ");

  const xTickCount = Math.min(chartWidth < 600 ? 3 : 6, maxMonth);
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) => Math.round((i / xTickCount) * maxMonth));
  const uniqueXTicks = [...new Set(xTicks)];

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * spanY);
  const activePoint = hoverIdx !== null ? parsed[hoverIdx] : parsed[parsed.length - 1];

  return (
    <div ref={container} className="financial-chart simulation-chart">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--chart-1)" }} aria-hidden="true" />
            <span className="font-medium text-foreground">{isPt ? "Montante acumulado" : "Projected balance"}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: "var(--chart-3)" }} aria-hidden="true" />
            <span className="font-medium text-foreground">{isPt ? "Total investido" : "Total contributed"}</span>
          </span>
        </div>
      </div>

      {activePoint && (
        <div className="mb-2 flex flex-wrap items-center gap-4 rounded-xl border border-border bg-background px-3 py-2 text-xs">
          <span className="font-semibold text-foreground">
            {isPt ? `Mês ${activePoint.month}` : `Month ${activePoint.month}`}
          </span>
          <span className="tabular-nums text-muted-foreground">
            {isPt ? "Investido:" : "Invested:"}{" "}
            <strong className="text-foreground">{formatMoney(activePoint.contributed, currency, language)}</strong>
          </span>
          <span className="tabular-nums text-muted-foreground">
            {isPt ? "Juros:" : "Interest:"}{" "}
            <strong style={{ color: "var(--chart-3)" }}>{formatMoney(activePoint.interest, currency, language)}</strong>
          </span>
          <span className="tabular-nums text-muted-foreground">
            {isPt ? "Saldo:" : "Balance:"}{" "}
            <strong className="text-primary">{formatMoney(activePoint.balance, currency, language)}</strong>
          </span>
        </div>
      )}

      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={isPt ? "Gráfico com rolagem horizontal" : "Horizontally scrollable chart"}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label={title}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="meridianSimBalanceGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal grid + Y labels */}
          {yTicks.map((val, idx) => {
            const y = yOf(val);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  opacity="0.65"
                >
                  {formatMoney(val, currency, language, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </text>
              </g>
            );
          })}

          {/* Elapsed-month X ticks */}
          {uniqueXTicks.map((m) => {
            const x = xOf(m);
            return (
              <g key={m}>
                <line
                  x1={x}
                  y1={padTop}
                  x2={x}
                  y2={padTop + plotH}
                  stroke="currentColor"
                  strokeOpacity="0.08"
                />
                <text
                  x={x}
                  y={padTop + plotH + 16}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                  opacity="0.7"
                >
                  {m}
                </text>
              </g>
            );
          })}

          <text
            x={padLeft + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            fontSize="11"
            fill="currentColor"
            opacity="0.75"
          >
            {isPt ? "Meses decorridos (0 a " + maxMonth + ")" : "Elapsed months (0 to " + maxMonth + ")"}
          </text>

          <path d={areaPath} fill="url(#meridianSimBalanceGrad)" />
          <path d={contributedPath} fill="none" stroke="var(--chart-3)" strokeWidth="1.75" strokeDasharray="4 3" />
          <path d={balancePath} fill="none" stroke="var(--chart-1)" strokeWidth="2.4" />

          {/* Interactive hover columns */}
          {parsed.map((p, idx) => {
            const x = xOf(p.month);
            const colW = Math.max(plotW / parsed.length, 6);
            return (
              <rect
                key={p.month}
                x={x - colW / 2}
                y={padTop}
                width={colW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}

          {hoverIdx !== null && parsed[hoverIdx] && (
            <circle
              cx={xOf(parsed[hoverIdx].month)}
              cy={yOf(parsed[hoverIdx].balance)}
              r="4.5"
              fill="var(--chart-1)"
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          )}
        </svg>
      </div>
    </div>
  );
}
