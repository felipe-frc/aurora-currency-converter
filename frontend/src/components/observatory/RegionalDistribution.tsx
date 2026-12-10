import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { platformApi, isPlatformBackendConfigured } from "@/services/platformApi";
import type { ObservatorySnapshot } from "@/types/platform";
import { formatNumber } from "@/utils/financialFormatters";
import { indicatorName, observatoryMethodology, observatoryPeriod, observatoryProvider, observatoryRegion, observatoryValue } from "./observatoryFormat";
import { aggregateRegions } from "./observatoryComparisons";

type DistributionIndicator = "gdp" | "population";
interface DistributionProps {
  snapshots?: Partial<Record<DistributionIndicator, ObservatorySnapshot>>;
  language: string;
}
const circumference = 2 * Math.PI * 58;

/** Queries only while mounted, using the existing snapshot cache and cancellation. */
export function RegionalDistribution({ snapshots, language }: DistributionProps) {
  const [mode, setMode] = useState<DistributionIndicator>("gdp"), [active, setActive] = useState<string>();
  const supplied = snapshots?.[mode]?.indicator.id === mode ? snapshots[mode] : undefined;
  const query = useQuery({
    queryKey: ["observatory", "snapshot", mode],
    queryFn: ({ signal }) => platformApi.getObservatorySnapshot(mode, signal),
    enabled: !supplied && isPlatformBackendConfigured(),
    staleTime: 60_000,
  });
  const snapshot = supplied ?? (query.data?.indicator.id === mode ? query.data : undefined);
  const sample = snapshot ? aggregateRegions(snapshot) : undefined, isPt = language === "pt-BR";
  const totalText = sample && snapshot ? observatoryValue({ value: sample.total, unit: snapshot.indicator.unit }, language) : "";
  const currencyTotal = totalText.match(/^(\D*\$)\s*(.*)$/);
  return (
    <section className="observatory-distribution" aria-label={isPt ? "Distribuição por região" : "Regional distribution"}>
      <header className="observatory-visual-heading">
        <h3>{isPt ? "Distribuição por região" : "Regional distribution"}</h3>
        <div
          className="observatory-distribution-switch"
          role="group"
          aria-label={isPt ? "Indicador da distribuição" : "Distribution indicator"}
        >
          {(["gdp", "population"] as const).map(id => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                setActive(undefined);
              }}
            >
              {id === "gdp" ? isPt ? "PIB nominal" : "Nominal GDP" : isPt ? "População" : "Population"}
            </button>
          ))}
        </div>
      </header>
      {!sample || sample.comparison.reason || !sample.segments.length || Number(sample.total) <= 0 ? (
        <p role="status" className="observatory-comparison-note">
          {query.isFetching
            ? isPt ? "Carregando amostra verificável…" : "Loading a verifiable sample…"
            : query.isError ? isPt ? "Distribuição temporariamente indisponível: falha ao carregar o snapshot." : "Distribution temporarily unavailable: snapshot could not be loaded."
            : isPt ? "Distribuição indisponível: não há amostra comparável suficiente." : "Distribution unavailable: there is no sufficient comparable sample."}
          {query.isError && <> <button className="text-primary underline" type="button" onClick={() => void query.refetch()}>{isPt ? "Tentar novamente" : "Try again"}</button></>}
        </p>
      ) : <>
        <div className="observatory-distribution-body"><div className="observatory-donut">
          <svg viewBox="0 0 160 160" role="group" aria-label={`${indicatorName(snapshot!.indicator, language)} · ${sample.comparison.period}`}>
            {sample.segments.filter(segment => segment.share > 0).map(segment => {
              const offset = segment.start * circumference;
              const name = observatoryRegion(segment.region, language), label = `${name}: ${formatNumber(segment.share * 100, language, 1, 1)}%, ${observatoryValue({ value: segment.value, unit: snapshot!.indicator.unit }, language)}`;
              return (
                <circle
                  key={segment.region}
                  cx="80" cy="80" r="58" fill="none"
                  stroke={segment.color}
                  strokeWidth="19"
                  strokeDasharray={`${segment.share * circumference} ${circumference}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 80 80)"
                  className="observatory-donut-segment"
                  data-active={active === segment.region}
                  data-muted={!!active && active !== segment.region}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={active === segment.region}
                  onPointerEnter={event => {
                    if (event.pointerType !== "touch") setActive(segment.region);
                  }}
                  onPointerLeave={event => {
                    if (event.pointerType !== "touch") setActive(undefined);
                  }}
                  onFocus={() => setActive(segment.region)}
                  onBlur={() => setActive(undefined)}
                  onClick={() => setActive(segment.region)}
                  onKeyDown={event => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setActive(current => current === segment.region ? undefined : segment.region);
                    }
                    if (event.key === "Escape") setActive(undefined);
                  }}
                >
                  <title>{label}</title>
                </circle>
              );
            })}
          </svg>
          <div className="observatory-donut-total">
            <span>{isPt ? "Total da amostra" : "Sample total"}</span>
            <strong title={sample.total}>
              {currencyTotal ? <><span>{currencyTotal[1]}</span><span>{currencyTotal[2]}</span></> : totalText}
            </strong>
            <small>{sample.comparison.period}</small>
          </div>
        </div>
        <ul className="observatory-region-legend">
          {sample.segments.map(segment => (
            <li key={segment.region}>
              <button
                type="button"
                data-active={active === segment.region}
                data-muted={!!active && active !== segment.region}
                aria-pressed={active === segment.region}
                onPointerEnter={event => {
                  if (event.pointerType !== "touch") setActive(segment.region);
                }}
                onPointerLeave={event => {
                  if (event.pointerType !== "touch") setActive(undefined);
                }}
                onFocus={() => setActive(segment.region)}
                onBlur={() => setActive(undefined)}
                onClick={() => setActive(segment.region)}
                onKeyDown={event => {
                  if (event.key === "Escape") setActive(undefined);
                }}
              >
                <i style={{ background: segment.color }} aria-hidden="true" />
                <span>{observatoryRegion(segment.region, language)}</span>
                <strong>{formatNumber(segment.share * 100, language, 1, 1)}%</strong>
                <small title={segment.value}>
                  {observatoryValue({ value: segment.value, unit: snapshot!.indicator.unit }, language)} · {segment.economies} {isPt ? "economias" : "economies"}
                </small>
              </button>
            </li>
          ))}
        </ul></div>
        <p className="observatory-comparison-note">{observatoryPeriod(sample.comparison.period, language)} · {sample.comparison.rows.length}/{sample.comparison.eligible} {isPt ? "economias elegíveis" : "eligible economies"}</p>
      </>}
      {snapshot && (
        <details className="observatory-comparison-note">
          <summary>{isPt ? "Metodologia e cobertura" : "Methodology and coverage"}</summary>
          {sample && <>
        <p className="observatory-comparison-note">
          {isPt ? "Total da amostra coberta; não representa o total mundial integral." : "Total of the covered sample; this is not the complete world total."}
        </p>
        <p className="observatory-comparison-note">
          {sample.comparison.missing} {isPt ? "sem dados compatíveis" : "without compatible data"} · {sample.comparison.otherPeriods} {isPt ? "de outros períodos, excluídas" : "from other periods, excluded"}
        </p>

          </>}
          <p>{observatoryMethodology(snapshot.indicator.id, snapshot.indicator.methodology, language)}</p>
          <p>{isPt
            ? "Soma somente economias identificadas no catálogo, de uma mesma série, unidade e ano. Utiliza o ano comum com maior cobertura entre as últimas observações disponíveis; em empate, o mais recente. Não inclui agregados regionais da fonte."
            : "Sums only catalogued economies from one series, unit and year. Uses the common year with the widest coverage among available latest observations; ties use the newer year. Source regional aggregates are excluded."}</p>
          {sample && (
            <p>{sample.comparison.rows.filter(row => row.observation.isLagged || row.observation.isStale).length} {isPt
              ? "observações com referência ou sincronização antiga na amostra."
              : "observations with an older reference or synchronization in the sample."}</p>
          )}
        <p className="observatory-comparison-note">
          <a href={snapshot.indicator.sourceUrl} target="_blank" rel="noreferrer">
            {observatoryProvider("World Bank", language)} · {snapshot.indicator.sourceCode}
          </a> · {snapshot.indicator.license}
        </p>
        </details>
      )}

    </section>
  );
}
