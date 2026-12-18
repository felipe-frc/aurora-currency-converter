import { PageHeader } from "@/components/portal/PageHeader";
import {
  BackendUnavailableBanner,
  ErrorCard,
  LoadingCard,
} from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import {
  localizeProviderConfigState,
  localizeProviderHealthStatus,
} from "@/utils/financialFormatters";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, ShieldCheck as PageIcon } from "lucide-react";

export default function SourcesPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const backendEnabled = isPlatformBackendConfigured();

  const providersQuery = useQuery({
    queryKey: ["sources", "providers"],
    queryFn: ({ signal }) => platformApi.getProviders(signal),
    enabled: backendEnabled,
  });

  const healthBadgeStyle = (health?: string) => {
    switch (health) {
      case "Operational":
        return "bg-emerald-500/15 text-positive";
      case "PartiallyOperational":
      case "StaleData":
        return "bg-warning/15 text-warning";
      case "TemporarilyUnavailable":
      case "RateLimitReached":
        return "bg-destructive/15 text-destructive";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  const formatTs = (iso?: string | null) => {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat(isPt ? "pt-BR" : "en-US", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const localizeFreshness = (state?: string | null) => {
    if (!state) return "—";
    const pt: Record<string, string> = {
      fresh: "Atualizado",
      stale: "Desatualizado (>48h)",
      serving_persisted_fallback: "Fallback persistido ativo",
      degraded_cached: "Cache degradado",
      unavailable: "Indisponível",
      awaiting_first_validation: "Aguardando primeira chamada",
      not_applicable: "Não aplicável",
    };
    const en: Record<string, string> = {
      fresh: "Fresh",
      stale: "Stale (>48h)",
      serving_persisted_fallback: "Serving persisted fallback",
      degraded_cached: "Degraded cache",
      unavailable: "Unavailable",
      awaiting_first_validation: "Awaiting first validation",
      not_applicable: "Not applicable",
    };
    return (isPt ? pt : en)[state] ?? state;
  };

  return (
    <div className="intelligence-page page-sources">
      <PageHeader title={isPt ? "Fontes de Dados, Licenças e Metodologia" : "Data Sources, Licensing & Methodology"} description={isPt ? "A origem de cada número, com transparência." : "The origin of every number, transparently."} eyebrow={isPt ? "Transparência & governança" : "Transparency & governance"} icon={PageIcon}><p className="mt-1 text-sm text-muted-foreground">
        {isPt
          ? "Governança transparente diferenciando estado de configuração, saúde operacional real (baseada em evidências de ingestão), licenças, limites e restrições."
          : "Transparent governance separating configuration state from live operational health (grounded in real ingestion evidence), licenses, rate limits, and constraints."}
      </p></PageHeader>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : providersQuery.isLoading ? (
        <LoadingCard />
      ) : providersQuery.error ? (
        <ErrorCard message={(providersQuery.error as Error).message} onRetry={() => providersQuery.refetch()} />
      ) : (
        <div className="provider-register">
          {(providersQuery.data ?? []).map((p) => {
            const configState = p.configurationState ?? (p.operationalState === "Active" ? "Enabled" : p.operationalState);
            const healthStatus = p.healthStatus ?? "NotYetValidated";
            return (
              <article
                key={p.slug}
                className="financial-surface provider-record"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-foreground">{p.displayName}</h2>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      {p.category} · {p.slug}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="rounded-full border border-border/60 bg-background/70 px-2.5 py-0.5 text-[10px] font-medium text-foreground">
                      {isPt ? "Config:" : "Config:"} {localizeProviderConfigState(configState, language)}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${healthBadgeStyle(healthStatus)}`}>
                      {localizeProviderHealthStatus(healthStatus, language)}
                    </span>
                  </div>
                </div>

                <dl className="mt-3 space-y-1.5 text-muted-foreground">
                  <div>
                    <dt className="inline font-semibold text-foreground">
                      {isPt ? "Licença: " : "License: "}
                    </dt>
                    <dd className="inline">{p.licenseSummary}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-foreground">
                      {isPt ? "Permissões: " : "Permissions: "}
                    </dt>
                    <dd className="inline">
                      {isPt ? "Exibição pública" : "Public display"}:{" "}
                      <strong>{p.allowsPublicDisplay ? (isPt ? "Sim" : "Yes") : (isPt ? "Não" : "No")}</strong> ·{" "}
                      {isPt ? "Redistribuição / Exportação" : "Redistribution / Export"}:{" "}
                      <strong>{p.allowsRedistribution ? (isPt ? "Sim" : "No") : (isPt ? "Bloqueada" : "Blocked")}</strong>
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-foreground">
                      {isPt ? "Limites / Cache: " : "Limits / Cache: "}
                    </dt>
                    <dd className="inline">{p.rateLimitSummary}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-foreground">
                      {isPt ? "Atribuição: " : "Attribution: "}
                    </dt>
                    <dd className="inline">{p.attributionText}</dd>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/50 bg-background/40 p-2.5 text-[11px]">
                    <div>
                      <span className="text-muted-foreground">{isPt ? "Última tentativa:" : "Last attempt:"} </span>
                      <span className="font-mono text-foreground">{formatTs(p.lastAttemptAtUtc)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{isPt ? "Último sucesso:" : "Last success:"} </span>
                      <span className="font-mono text-foreground">{formatTs(p.lastSuccessAtUtc)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{isPt ? "Última observação:" : "Latest ref date:"} </span>
                      <span className="font-mono text-foreground">{p.lastValidObservationDate ?? "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{isPt ? "Freshness:" : "Freshness:"} </span>
                      <span className="font-medium text-foreground">{localizeFreshness(p.freshnessState)}</span>
                    </div>
                  </div>

                  {(p.knownLimitation || p.unavailabilityReason) && (
                    <div className="rounded-lg border border-warning/30 bg-warning/10 p-2 text-foreground">
                      {p.knownLimitation || p.unavailabilityReason}
                    </div>
                  )}
                </dl>

                {p.documentationUrl && (
                  <a
                    href={p.documentationUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    {isPt ? "Documentação oficial" : "Official documentation"}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {isPt ? "Recursos visuais e gráficos: " : "Visual and charting assets: "}
        <a className="portal-section-link" href="https://github.com/hampusborgos/country-flags" target="_blank" rel="noreferrer">hampusborgos/country-flags</a>
        {isPt
          ? " (domínio público / Wikimedia Commons, proporções originais). Fontes Inter e Manrope: SIL OFL 1.1. Gráficos: TradingView Lightweight Charts (Apache 2.0). Ícones: Lucide (ISC)."
          : " (public domain / Wikimedia Commons, original proportions). Inter and Manrope fonts: SIL OFL 1.1. Charts: TradingView Lightweight Charts (Apache 2.0). Icons: Lucide (ISC)."}
      </p>
      <section className="financial-surface space-y-2 text-sm">
        <h2>Meridian Earth</h2>
        <p>{isPt ? "Superfície e luzes noturnas" : "Terrain and night lights"} · NASA Earth Observatory · <a className="portal-section-link" href="https://science.nasa.gov/earth/earth-observatory/blue-marble/">Blue Marble (2004)</a> · <a className="portal-section-link" href="https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/">Black Marble (2016)</a> · <a className="portal-section-link" href="https://www.nasa.gov/nasa-brand-center/images-and-media/">NASA Media Usage Guidelines</a></p>
        <p>{isPt ? "Luzes urbanas e iluminação solar são referências visuais, sem significado econômico. Fronteiras generalizadas do Natural Earth 1:110m. Pontos auxiliam a seleção de pequenos territórios." : "Urban lights and sunlight are visual context only. Generalized Natural Earth 1:110m boundaries. Points assist small territory selection."}</p>
      </section>
    </div>
  );
}
