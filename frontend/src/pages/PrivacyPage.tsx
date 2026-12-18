import { useState } from "react";
import { Link } from "wouter";
import { ShieldCheck as PageIcon, SlidersHorizontal, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/portal/PageHeader";
import { useConsent } from "@/contexts/consent";
import { useLanguage } from "@/contexts/useLanguage";

export default function PrivacyPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const { ga4Configured, analyticsGranted, openPreferences, clearAllLocalData } = useConsent();
  const [clearStatus, setClearStatus] = useState<string | null>(null);

  const handleClear = () => {
    const removed = clearAllLocalData();
    setClearStatus(
      isPt
        ? removed > 0
          ? `${removed} chave(s) local(is) removida(s) deste navegador.`
          : "Nenhum registro local estava salvo neste navegador."
        : removed > 0
          ? `${removed} local key(s) removed from this browser.`
          : "No local records were stored in this browser."
    );
  };

  return (
    <div className="intelligence-page page-privacy space-y-6">
      <PageHeader
        title={isPt ? "Política de Privacidade e Cookies" : "Privacy & Cookie Policy"}
        description={
          isPt
            ? "Transparência sobre dados locais, cookies, serviços de terceiros e direitos previstos na LGPD (Lei nº 13.709/2018)."
            : "Transparency regarding local browser data, cookies, third-party services, and data subject rights (LGPD — Brazilian Law No. 13.709/2018)."
        }
        eyebrow={isPt ? "Privacidade & LGPD" : "Privacy & Data Protection"}
        icon={PageIcon}
      />

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "1. Escopo e ausência de cadastro no servidor" : "1. Scope and absence of server-side user accounts"}
        </h2>
        <p>
          {isPt
            ? "O Meridian — Global Financial Intelligence é um portal público e gratuito de consulta a dados financeiros e econômicos. A plataforma não exige cadastro, não possui contas de usuário, não realiza cobranças, não recebe uploads e não armazena dados pessoais identificáveis em banco de dados no servidor."
            : "Meridian — Global Financial Intelligence is a free public financial and economic intelligence portal. It requires no registration, has no user accounts, processes no payments, accepts no file uploads, and stores no personally identifiable data in a server database."}
        </p>
        <p>
          {isPt
            ? "Os parâmetros inseridos em simuladores e calculadoras são processados apenas em memória para retornar o cálculo solicitado e não são associados a perfis individuais."
            : "Inputs entered into simulators and calculators are processed solely in memory to return the requested calculation and are not linked to individual user profiles."}
        </p>
      </section>

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "2. Dados armazenados localmente no navegador (localStorage)" : "2. Data stored locally in your browser (localStorage)"}
        </h2>
        <p>
          {isPt
            ? "Para funcionamento essencial e preservação das suas preferências de interface, o Meridian grava exclusivamente no armazenamento local (localStorage) do seu dispositivo — sem envio automático ao servidor:"
            : "For essential operation and interface preferences, Meridian writes exclusively to your device's localStorage — without automatic upload to the server:"}
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li><code>aurora_language</code> — {isPt ? "idioma selecionado (pt-BR ou en-US)." : "selected interface language (pt-BR or en-US)."}</li>
          <li><code>aurora_theme</code> — {isPt ? "tema visual selecionado (claro ou escuro)." : "selected visual theme (light or dark)."}</li>
          <li><code>aurora_portal_favorites_v1</code> — {isPt ? "indicadores, moedas e ativos marcados como favoritos." : "bookmarked indicators, currencies, and assets."}</li>
          <li><code>aurora_fx_basket</code> — {isPt ? "cesta de moedas configurada no estúdio de câmbio." : "currency basket configured in the FX Studio."}</li>
          <li><code>aurora_conversion_history</code> / <code>aurora_favorite_pairs</code> — {isPt ? "histórico local e pares favoritos de câmbio." : "local conversion history and favorite FX pairs."}</li>
          <li><code>meridian_consent_v1</code> — {isPt ? "registro da sua escolha sobre cookies analíticos opcionais." : "record of your optional analytics consent choice."}</li>
        </ul>
        <p>
          {isPt
            ? "A aplicação não utiliza sessionStorage nem grava cookies próprios de rastreamento publicitário."
            : "The application does not use sessionStorage and does not set first-party advertising cookies."}
        </p>
      </section>

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "3. Logs técnicos, cache e bases legais (LGPD)" : "3. Technical logs, caching, and legal bases (LGPD)"}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-foreground">{isPt ? "Proteção contra abuso (rate limiting):" : "Abuse protection (rate limiting):"}</strong>{" "}
            {isPt
              ? "a API utiliza o endereço IP de conexão em memória/Redis por janela efêmera de 60 segundos exclusivamente para controle de taxa e disponibilidade (legítimo interesse / segurança da aplicação, Art. 7º, IX da LGPD), sem persistência em banco relacional."
              : "the API uses the connection IP address in Redis/memory for an ephemeral 60-second window strictly for rate limiting and availability (legitimate interest / security), without relational database persistence."}
          </li>
          <li>
            <strong className="text-foreground">{isPt ? "Logs estruturados:" : "Structured logs:"}</strong>{" "}
            {isPt
              ? "erros técnicos e identificadores de correlação (X-Correlation-ID) são sanitizados para impedir vazamento de credenciais ou conteúdo pessoal."
              : "technical errors and correlation IDs (X-Correlation-ID) are sanitized to prevent leakage of credentials or personal content."}
          </li>
          <li>
            <strong className="text-foreground">{isPt ? "Medição analítica opcional (Google Analytics 4):" : "Optional analytics (Google Analytics 4):"}</strong>{" "}
            {isPt
              ? `quando configurado externamente, o GA4 opera com Consent Mode v2 bloqueado por padrão e só é ativado mediante consentimento expresso (Art. 7º, I da LGPD). Estado atual neste ambiente: ${ga4Configured ? (analyticsGranted ? "configurado e autorizado por você" : "configurado e desativado até consentimento") : "desativado (sem Measurement ID configurado)"}.`
              : `when externally configured, GA4 operates with Consent Mode v2 denied by default and loads only after explicit consent. Current status in this environment: ${ga4Configured ? (analyticsGranted ? "configured and granted by you" : "configured and disabled pending consent") : "disabled (no Measurement ID configured)"}.`}
          </li>
        </ul>
      </section>

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "4. Serviços de terceiros e transferência internacional" : "4. Third-party services and international transfers"}
        </h2>
        <p>
          {isPt
            ? "As páginas de Mercados e o painel do Meridian Earth carregam widgets oficiais somente exibição do TradingView (s3.tradingview.com / tradingview-widget.com). Ao visualizar esses widgets, seu navegador estabelece conexão direta com servidores do TradingView, podendo envolver transferência internacional de metadados técnicos (IP, user-agent e cookies do próprio provedor), regida pela política de privacidade do TradingView."
            : "Market pages and the Meridian Earth panel embed official display-only TradingView widgets (s3.tradingview.com / tradingview-widget.com). Viewing these widgets connects your browser directly to TradingView servers, which may involve international transfer of technical metadata (IP, user-agent, provider cookies) governed by TradingView's privacy policy."}
        </p>
        <p>
          {isPt
            ? "As consultas a provedores públicos de dados financeiros (BCB, IBGE, BEA, BLS, Eurostat, World Bank, EIA, SEC EDGAR, CVM, BIS, Frankfurter e Coin Metrics) são executadas pelo back-end sem envio de dados pessoais dos visitantes. Consulte os detalhes completos em "
            : "Queries to public financial data providers (BCB, IBGE, BEA, BLS, Eurostat, World Bank, EIA, SEC EDGAR, CVM, BIS, Frankfurter, and Coin Metrics) are executed server-side without transmitting visitor personal data. See full governance details on "}
          <Link href="/sources" className="font-medium text-primary hover:underline">
            {isPt ? "Fontes e Licenças" : "Sources & Licenses"}
          </Link>.
        </p>
      </section>

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "5. Direitos do titular e controle imediato" : "5. Data subject rights and immediate controls"}
        </h2>
        <p>
          {isPt
            ? "Nos termos do Art. 18 da LGPD, você pode confirmar a existência de tratamento, acessar, corrigir, eliminar dados e revogar consentimentos a qualquer momento. Como os dados de preferência residem localmente no seu navegador, você pode gerenciá-los ou removê-los imediatamente abaixo:"
            : "Under LGPD Article 18, you may confirm processing, access, correct, delete data, and revoke consent at any time. Because preference data resides locally in your browser, you can manage or clear it immediately below:"}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={openPreferences}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-95"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {isPt ? "Gerenciar preferências de privacidade" : "Manage privacy preferences"}
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-accent"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {isPt ? "Limpar dados e preferências locais" : "Clear local data and preferences"}
          </button>
        </div>
        {clearStatus && (
          <p role="status" className="text-xs font-medium text-primary">
            {clearStatus}
          </p>
        )}
      </section>

      <section className="financial-surface space-y-2 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "6. Controlador e canal de contato de privacidade" : "6. Data controller and privacy contact channel"}
        </h2>
        <p>
          {isPt
            ? "Projeto mantido publicamente no repositório oficial do mantenedor (GitHub: felipe-frc/aurora-currency-converter). Para operação em produção pública sob domínio próprio, os dados definitivos do controlador, encarregado pelo tratamento de dados pessoais (DPO) e endereço de e-mail institucional de privacidade deverão ser publicados pelo proprietário antes do lançamento definitivo."
            : "Publicly maintained via the official repository (GitHub: felipe-frc/aurora-currency-converter). For public production operation under a custom domain, definitive data controller identification, Data Protection Officer (DPO) details, and a dedicated privacy contact e-mail must be published by the project owner prior to public launch."}
        </p>
      </section>
    </div>
  );
}
