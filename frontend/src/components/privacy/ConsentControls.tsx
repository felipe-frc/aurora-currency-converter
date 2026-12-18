import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ShieldCheck, Trash2, X } from "lucide-react";
import { useConsent } from "@/contexts/consent";
import { useLanguage } from "@/contexts/useLanguage";

export function ConsentControls() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const {
    analyticsGranted,
    hasMadeChoice,
    ga4Configured,
    preferencesOpen,
    openPreferences,
    closePreferences,
    acceptAll,
    rejectOptional,
    savePreferences,
    clearAllLocalData,
  } = useConsent();

  const [draftOverride, setDraftOverride] = useState<boolean | null>(null);
  const draftAnalytics = draftOverride ?? analyticsGranted;
  const [clearedFeedback, setClearedFeedback] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const handleClose = () => {
    setDraftOverride(null);
    closePreferences();
  };

  useEffect(() => {
    if (!preferencesOpen) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDraftOverride(null);
        closePreferences();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openerRef.current?.focus?.();
    };
  }, [preferencesOpen, closePreferences]);

  const handleClearLocalData = () => {
    const count = clearAllLocalData();
    setClearedFeedback(
      isPt
        ? count > 0
          ? `${count} registro(s) local(is) removido(s) deste navegador.`
          : "Nenhum dado local encontrado neste navegador."
        : count > 0
          ? `${count} local record(s) removed from this browser.`
          : "No local records were found in this browser."
    );
  };

  return (
    <>
      {ga4Configured && !hasMadeChoice && !preferencesOpen && (
        <aside
          role="region"
          aria-label={isPt ? "Preferências de privacidade e cookies" : "Privacy and cookie preferences"}
          className="fixed bottom-4 right-4 z-50 w-[min(420px,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xl"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="space-y-1.5 text-xs">
              <p className="font-semibold text-foreground">
                {isPt ? "Privacidade e cookies (LGPD)" : "Privacy and cookies"}
              </p>
              <p className="leading-relaxed text-muted-foreground">
                {isPt
                  ? "O Meridian armazena preferências essenciais localmente no navegador e oferece medição analítica opcional (Google Analytics 4) apenas mediante seu consentimento. "
                  : "Meridian stores essential preferences locally in your browser and offers optional analytics (Google Analytics 4) only with your consent. "}
                <Link href="/privacy" className="font-medium text-primary hover:underline">
                  {isPt ? "Política de Privacidade" : "Privacy Policy"}
                </Link>
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={rejectOptional}
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              {isPt ? "Rejeitar opcionais" : "Reject optional"}
            </button>
            <button
              type="button"
              onClick={openPreferences}
              className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              {isPt ? "Personalizar" : "Customize"}
            </button>
            <button
              type="button"
              onClick={acceptAll}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-95"
            >
              {isPt ? "Aceitar opcionais" : "Accept optional"}
            </button>
          </div>
        </aside>
      )}

      {preferencesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="meridian-privacy-dialog-title"
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-2xl focus:outline-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 id="meridian-privacy-dialog-title" className="text-base font-bold text-foreground">
                  {isPt ? "Preferências de Privacidade e Cookies" : "Privacy & Cookie Preferences"}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label={isPt ? "Fechar preferências de privacidade" : "Close privacy preferences"}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {isPt
                ? "O Meridian é uma plataforma pública sem contas de usuário e sem armazenamento de dados pessoais em servidor. Gerencie suas preferências locais e consentimentos abaixo."
                : "Meridian is a public platform without user accounts or server-side personal data storage. Manage your local preferences and optional consents below."}
            </p>

            <div className="mt-4 space-y-3">
              <section className="rounded-xl border border-border/70 bg-background/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-foreground">
                    {isPt ? "Essenciais e preferências locais (localStorage)" : "Essential & local preferences (localStorage)"}
                  </h3>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {isPt ? "Sempre ativo" : "Always active"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {isPt
                    ? "Salva apenas no seu navegador: idioma, tema claro/escuro, favoritos, cesta de moedas, histórico de conversões e sua escolha de privacidade."
                    : "Stored only in your browser: language, light/dark theme, favorites, currency basket, conversion history, and your privacy choice."}
                </p>
              </section>

              <section className="rounded-xl border border-border/70 bg-background/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="meridian-consent-analytics" className="text-xs font-semibold text-foreground">
                    {isPt ? "Analíticos opcionais (Google Analytics 4)" : "Optional analytics (Google Analytics 4)"}
                  </label>
                  <input
                    id="meridian-consent-analytics"
                    type="checkbox"
                    checked={draftAnalytics}
                    disabled={!ga4Configured}
                    onChange={(e) => setDraftOverride(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {ga4Configured
                    ? isPt
                      ? "Medição agregada de navegação (apenas caminho da página, sem dados pessoais ou valores de calculadoras), com Consent Mode v2."
                      : "Aggregated page-path navigation telemetry only (no personal data or calculator values), using Consent Mode v2."
                    : isPt
                      ? "Desativado neste ambiente: nenhum Measurement ID do Google Analytics 4 está configurado."
                      : "Disabled in this environment: no Google Analytics 4 Measurement ID is configured."}
                </p>
              </section>

              <section className="rounded-xl border border-border/70 bg-background/60 p-3">
                <h3 className="text-xs font-semibold text-foreground">
                  {isPt ? "Widgets de terceiros (TradingView)" : "Third-party widgets (TradingView)"}
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {isPt
                    ? "Páginas de mercados e o painel do Meridian Earth incorporam widgets oficiais somente exibição do TradingView, sujeitos à política de privacidade do próprio provedor."
                    : "Market pages and the Meridian Earth panel embed display-only official TradingView widgets, subject to TradingView's own privacy policy."}
                </p>
              </section>

              <section className="rounded-xl border border-border/70 bg-background/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-foreground">
                      {isPt ? "Limpar dados locais" : "Clear local data"}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {isPt
                        ? "Remove favoritos, histórico de câmbio, cesta e preferências salvas neste navegador."
                        : "Removes favorites, FX history, basket, and saved preferences in this browser."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearLocalData}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {isPt ? "Limpar dados locais" : "Clear local data"}
                  </button>
                </div>
                {clearedFeedback && (
                  <p role="status" className="mt-2 text-xs font-medium text-primary">
                    {clearedFeedback}
                  </p>
                )}
              </section>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
              <div className="flex gap-3 text-xs">
                <Link href="/privacy" onClick={handleClose} className="text-primary hover:underline">
                  {isPt ? "Política de Privacidade" : "Privacy Policy"}
                </Link>
                <Link href="/terms" onClick={handleClose} className="text-primary hover:underline">
                  {isPt ? "Termos de Uso" : "Terms of Use"}
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={rejectOptional}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  {isPt ? "Rejeitar opcionais" : "Reject optional"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftOverride(null);
                    savePreferences({ analytics: draftAnalytics });
                  }}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent"
                >
                  {isPt ? "Salvar preferências" : "Save preferences"}
                </button>
                {ga4Configured && (
                  <button
                    type="button"
                    onClick={acceptAll}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-95"
                  >
                    {isPt ? "Aceitar opcionais" : "Accept optional"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
