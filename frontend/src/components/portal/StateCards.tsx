import { AlertTriangle, Clock, Database, Info, Loader2, ShieldAlert, Star } from "lucide-react";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import type { ProviderGovernanceDto } from "@/types/platform";

export function LoadingCard({ label }: { label?: string }) {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-3 rounded-2xl border border-border/60 bg-card/60 p-8 text-muted-foreground backdrop-blur-md"
    >
      <Loader2 className="h-5 w-5 animate-spin text-primary" />
      <span className="text-sm font-medium">{label ?? (isPt ? "Carregando..." : "Loading...")}</span>
    </div>
  );
}

export function ErrorCard({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-foreground"
    >
      <div className="flex items-center gap-2 font-semibold text-destructive">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="w-fit rounded-lg border border-border bg-background/70 px-3 py-1.5 text-xs font-medium hover:bg-accent"
        >
          {isPt ? "Tentar novamente" : "Retry"}
        </button>
      )}
    </div>
  );
}

export function EmptyCard({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card/50 p-6 text-sm text-muted-foreground">
      <Info className="h-4 w-4 shrink-0 text-primary" />
      <span>{message}</span>
    </div>
  );
}

export function BackendUnavailableBanner() {
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  return (
    <div
      role="status"
      className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm text-foreground"
    >
      <div className="mb-1 flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
        <Database className="h-4 w-4 shrink-0" />
        <span>{t.backendOfflineTitle}</span>
      </div>
      <p className="text-muted-foreground">{t.backendOfflineBody}</p>
    </div>
  );
}

export function ProviderUnavailableCard({
  reason,
  provider,
}: {
  reason?: string | null;
  provider?: ProviderGovernanceDto | null;
}) {
  const { language } = useLanguage();
  const t = getPortalCopy(language);

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-card/70 p-6 backdrop-blur-md">
      <div className="mb-2 flex items-center gap-2 text-base font-semibold text-amber-600 dark:text-amber-400">
        <ShieldAlert className="h-5 w-5 shrink-0" />
        <span>{t.unavailableTitle}</span>
      </div>
      <p className="mb-4 text-sm text-foreground">
        {reason || provider?.unavailabilityReason || "Provider currently unavailable."}
      </p>
      {provider && (
        <dl className="grid gap-2 rounded-xl border border-border/60 bg-background/50 p-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-muted-foreground">Provedor / Provider</dt>
            <dd className="text-foreground">{provider.displayName}</dd>
          </div>
          <div>
            <dt className="font-semibold text-muted-foreground">Status</dt>
            <dd className="text-foreground">{provider.operationalState}</dd>
          </div>
          <div>
            <dt className="font-semibold text-muted-foreground">Licença / License</dt>
            <dd className="text-foreground">{provider.licenseSummary}</dd>
          </div>
          <div>
            <dt className="font-semibold text-muted-foreground">Limites / Quotas</dt>
            <dd className="text-foreground">{provider.rateLimitSummary}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}

export function ProvenanceBar({
  provider,
  timestamp,
  isStale,
  attribution,
}: {
  provider: string;
  timestamp?: string;
  isStale?: boolean;
  attribution?: string;
}) {
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const formattedTime = timestamp
    ? new Date(timestamp).toLocaleString(language === "pt-BR" ? "pt-BR" : "en-US")
    : null;

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-background/60 px-2.5 py-0.5">
        <Database className="h-3 w-3 text-primary" />
        <strong>{t.sourceLabel}:</strong> {attribution || provider}
      </span>
      {formattedTime && (
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3" />
          {t.updatedLabel}: {formattedTime}
        </span>
      )}
      {isStale && (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-600 dark:text-amber-400">
          <AlertTriangle className="h-3 w-3" />
          {t.staleBadge}
        </span>
      )}
    </div>
  );
}

export function FavoriteToggleButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className="inline-flex items-center justify-center rounded-lg border border-border/60 bg-background/60 p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Star
        className={`h-4 w-4 ${active ? "fill-amber-400 text-amber-400" : ""}`}
      />
    </button>
  );
}
