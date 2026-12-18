import type { ReactNode } from "react";
import type { ObservatorySnapshot } from "@/types/platform";
import { FlagImage } from "@/components/currency/FlagImage";
import { countryName, indicatorName, observatoryMethodology, observatoryPeriod, observatoryProvider, observatoryUnit, observatoryValue } from "./observatoryFormat";
import { compareSnapshot, type RankedEconomy } from "./observatoryComparisons";

interface RankingProps {
  controls?: ReactNode;
  snapshot?: ObservatorySnapshot;
  selected?: string;
  onSelect: (iso3: string) => void;
  language: string;
}

function RankingRow({ row, selected, min, max, language, onSelect }: {
  row: RankedEconomy;
  selected?: string;
  min: number;
  max: number;
  language: string;
  onSelect: (iso3: string) => void;
}) {
  const range = max - min || 1, zero = -min / range * 100;
  const position = (row.amount - min) / range * 100;
  const provenance = `${observatoryProvider(row.observation.provider, language)} · ${row.observation.sourceSeries} · ${row.observation.period} · ${row.observation.unit} · ${row.observation.frequency} · ${row.observation.syncedAtUtc}${row.observation.sourceStatus ? ` · ${row.observation.sourceStatus}` : ""}`;
  return (
    <button
      type="button"
      className="observatory-ranking-row"
      data-selected={selected === row.country.iso3}
      onClick={() => onSelect(row.country.iso3)}
      aria-pressed={selected === row.country.iso3}
      aria-label={`${row.rank} · ${countryName(row.country, language)} · ${observatoryValue(row.observation, language)}`}
      aria-description={provenance}
    >
      <span className="observatory-ranking-position">{row.rank}</span>
      <span className="observatory-ranking-identity">
        <FlagImage countryCode={row.country.iso2} original decorative />
        <span>{countryName(row.country, language)}</span>
      </span>
      <strong className="observatory-ranking-value" title={row.observation.value}>
        {observatoryValue(row.observation, language)}
      </strong>
      <span className="observatory-ranking-bar" aria-hidden="true">
        <i className="observatory-ranking-zero" style={{ left: `${zero}%` }} />
        <i style={{ left: `${Math.min(zero, position)}%`, width: `${Math.abs(position - zero)}%` }} />
      </span>
    </button>
  );
}

/** Placement is intentionally left to the host; no route, tab, or global panel is added. */
export function EconomicRanking({ snapshot, selected, onSelect, language, controls }: RankingProps) {
  const isPt = language === "pt-BR", comparison = snapshot ? compareSnapshot(snapshot) : undefined;
  const rows = comparison?.rows ?? [], top = rows.slice(0, 10), chosen = rows.find(row => row.country.iso3 === selected);
  const min = Math.min(0, ...rows.map(row => row.amount)), max = Math.max(0, ...rows.map(row => row.amount));
  return (
    <section className="observatory-ranking" aria-label={isPt ? "Ranking econômico Top 10" : "Top 10 economic ranking"}>
      <header className="observatory-visual-heading">
        <div><h3>{isPt ? "Top 10 economias" : "Top 10 economies"}</h3>
        {snapshot && (
          <p>{indicatorName(snapshot.indicator, language)} · {observatoryUnit(snapshot.indicator.unit, language)}{comparison?.period && <> · {observatoryPeriod(comparison.period, language)} · {rows.length}/{comparison.eligible} {isPt ? "economias elegíveis" : "eligible economies"}</>}</p>
        )}
      </div>{controls}
      </header>
      {!comparison || comparison.reason ? (
        <p role="status" className="observatory-comparison-note">
          {isPt
            ? "Ranking indisponível: não há uma amostra de período e metodologia comparáveis suficiente."
            : "Ranking unavailable: there is no sufficient sample with a comparable period and methodology."}
        </p>
      ) : <>
        <div className="observatory-ranking-list">
          {top.map(row => (
            <RankingRow
              key={row.country.iso3}
              row={row}
              selected={selected}
              min={min}
              max={max}
              language={language}
              onSelect={onSelect}
            />
          ))}
        </div>
        {chosen && !top.includes(chosen) && (
          <div className="observatory-ranking-selected">
            <p className="observatory-comparison-note">{isPt ? "Economia selecionada" : "Selected economy"}</p>
            <RankingRow
              row={chosen}
              selected={selected}
              min={min}
              max={max}
              language={language}
              onSelect={onSelect}
            />
          </div>
        )}
        {selected && !chosen && (
          <p className="observatory-comparison-note">
            {isPt
              ? "A economia selecionada não tem observação comparável neste período."
              : "The selected economy has no comparable observation in this period."}
          </p>
        )}
      </>}
      {snapshot && (
        <details className="observatory-comparison-note">
          <summary>{isPt ? "Metodologia e cobertura" : "Methodology and coverage"}</summary>
          <p>{isPt ? "Classificação da amostra, não total mundial." : "Sample ranking, not a complete world ranking."}</p>
          <p>{isPt ? "Ordem decrescente; empates compartilham posição, sem saltos. Maior valor não significa melhor resultado." : "Descending values; ties share a dense rank. A higher value does not mean a better outcome."}</p>
          {comparison && <p>{comparison.missing} {isPt ? "sem dados compatíveis" : "without compatible data"} · {comparison.otherPeriods} {isPt ? "de outros períodos, excluídas" : "from other periods, excluded"}</p>}
          <p>{observatoryMethodology(snapshot.indicator.id, snapshot.indicator.methodology, language)}</p>
          <p>{isPt
            ? "Entre as últimas observações disponíveis, utiliza o ano comum com maior cobertura; em empate, o mais recente. Não recupera observações antigas ausentes do snapshot."
            : "Uses the common year with the widest coverage among available latest observations; ties use the newer year. Missing older observations are not reconstructed."}</p>
          {comparison && (
            <p>{rows.filter(row => row.observation.isLagged || row.observation.isStale).length} {isPt
              ? "observações com referência ou sincronização antiga na amostra."
              : "observations with an older reference or synchronization in the sample."}</p>
          )}
        <p className="observatory-comparison-note">
          <a href={snapshot.indicator.sourceUrl} target="_blank" rel="noreferrer">
            {observatoryProvider(snapshot.indicator.providerSlug === "world-bank" ? "World Bank" : "BIS", language)} · {snapshot.indicator.sourceCode}
          </a> · {snapshot.indicator.license}
        </p>
        </details>
      )}

    </section>
  );
}
