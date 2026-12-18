import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesCombined } from "lucide-react";
import { ErrorCard, LoadingCard } from "@/components/portal/StateCards";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import { indicatorName } from "./observatoryFormat";
import { EconomicRanking } from "./EconomicRanking";
import { RegionalDistribution } from "./RegionalDistribution";

/** Lazy host only: ranking, aggregation, provenance and queries retain their existing owners. */
export function WorldAnalysis({ language, selected, onSelect }: { language: string; selected?: string; onSelect: (iso3: string) => void }) {
  const isPt = language === "pt-BR", [indicator, setIndicator] = useState("gdp");
  const enabled = isPlatformBackendConfigured();
  const query = useQuery({ queryKey: ["observatory", "snapshot", indicator], queryFn: ({ signal }) => platformApi.getObservatorySnapshot(indicator, signal), enabled, staleTime: 60_000 });
  const data = query.data;
  const picker = (<div className="observatory-analysis-picker"><label htmlFor="world-ranking-indicator">{isPt ? "Indicador do ranking" : "Ranking indicator"}</label><select id="world-ranking-indicator" value={indicator} onChange={event => setIndicator(event.target.value)} disabled={!data}>
        {(data?.layers ?? [{ id: "gdp", namePt: "PIB nominal", nameEn: "Nominal GDP", providerSlug: "world-bank" }]).filter(layer => layer.providerSlug === "world-bank").map(layer => <option key={layer.id} value={layer.id}>{indicatorName(layer, language)}</option>)}
      </select></div>);
  return <section aria-label={isPt ? "Análise Mundial" : "World Analysis"}>
    <header className="observatory-analysis-heading"><h2><ChartNoAxesCombined size={23} aria-hidden="true" />{isPt ? "Análise Mundial" : "World Analysis"}</h2>

    </header>
    {!enabled ? <ErrorCard message={isPt ? "Análise indisponível neste ambiente." : "Analysis unavailable in this environment."} /> : <div className="observatory-analysis-grid">
      {query.isPending ? <LoadingCard /> : query.isError ? <ErrorCard message={isPt ? "Análise temporariamente indisponível." : "Analysis temporarily unavailable."} onRetry={() => void query.refetch()} /> : <EconomicRanking controls={picker} snapshot={data} selected={selected} onSelect={onSelect} language={language} />}
      <RegionalDistribution language={language} />
    </div>}
  </section>;
}
