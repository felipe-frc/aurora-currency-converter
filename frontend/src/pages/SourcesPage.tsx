import { useQuery } from "@tanstack/react-query";
import { ExternalLink, ShieldCheck } from "lucide-react";
import {
  BackendUnavailableBanner,
  ErrorCard,
  LoadingCard,
} from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";

export default function SourcesPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const backendEnabled = isPlatformBackendConfigured();

  const providersQuery = useQuery({
    queryKey: ["sources", "providers"],
    queryFn: ({ signal }) => platformApi.getProviders(signal),
    enabled: backendEnabled,
  });

  const translateState = (state: string) => {
    const mapPt: Record<string, string> = {
      Active: "Ativo",
      CredentialRequired: "Credencial pendente",
      LicenseRestricted: "Restrito por licença",
      Degraded: "Degradado",
    };
    const mapEn: Record<string, string> = {
      Active: "Active",
      CredentialRequired: "Credential required",
      LicenseRestricted: "License restricted",
      Degraded: "Degraded",
    };
    return (isPt ? mapPt : mapEn)[state] ?? state;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <ShieldCheck className="h-6 w-6 text-primary" />
          {isPt ? "Fontes de Dados, Licenças e Metodologia" : "Data Sources, Licensing & Methodology"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isPt
            ? "Transparência integral sobre provedores oficiais, licenças verificadas, limites de consumo, atribuições obrigatórias e premissas de cálculo."
            : "Full transparency on official providers, verified licenses, rate limits, mandatory attributions, and calculation methodology."}
        </p>
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : providersQuery.isLoading ? (
        <LoadingCard />
      ) : providersQuery.error ? (
        <ErrorCard message={(providersQuery.error as Error).message} onRetry={() => providersQuery.refetch()} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(providersQuery.data ?? []).map((p) => {
            const active = p.operationalState === "Active";
            return (
              <article
                key={p.slug}
                className="rounded-2xl border border-border/60 bg-card/70 p-5 text-xs backdrop-blur-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-foreground">{p.displayName}</h2>
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      {p.category} · {p.slug}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      active
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {translateState(p.operationalState)}
                  </span>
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
                  {p.unavailabilityReason && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-foreground">
                      {p.unavailabilityReason}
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
    </div>
  );
}
