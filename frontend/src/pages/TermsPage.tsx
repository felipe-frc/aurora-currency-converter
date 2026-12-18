import { Link } from "wouter";
import { Scale as PageIcon } from "lucide-react";
import { PageHeader } from "@/components/portal/PageHeader";
import { useLanguage } from "@/contexts/useLanguage";

export default function TermsPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";

  return (
    <div className="intelligence-page page-terms space-y-6">
      <PageHeader
        title={isPt ? "Termos de Uso e Transparência Financeira" : "Terms of Use & Financial Transparency"}
        description={
          isPt
            ? "Condições de uso, avisos regulatórios, limitações de dados financeiros e propriedade intelectual do Meridian."
            : "Conditions of use, regulatory disclaimers, financial data limitations, and intellectual property notices for Meridian."
        }
        eyebrow={isPt ? "Conformidade & transparência" : "Compliance & transparency"}
        icon={PageIcon}
      />

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "1. Natureza informativa e educacional (aviso CVM)" : "1. Informational and educational purpose"}
        </h2>
        <p>
          {isPt
            ? "O Meridian — Global Financial Intelligence tem finalidade exclusivamente informativa, analítica e educacional. A plataforma NÃO é instituição financeira autorizada pelo Banco Central do Brasil, NÃO é corretora ou distribuidora de valores mobiliários, NÃO presta consultoria ou análise de investimentos regulada pela CVM e NÃO executa ordens de compra, venda ou câmbio."
            : "Meridian — Global Financial Intelligence is provided strictly for informational, analytical, and educational purposes. It is NOT a licensed financial institution, NOT a securities broker-dealer, NOT a regulated investment advisory service, and does NOT execute trading or foreign exchange orders."}
        </p>
        <p>
          {isPt
            ? "Nenhum dado, gráfico, ranking, indicador macroeconômico ou resultado de calculadora constitui recomendação de investimento, oferta pública ou garantia de rentabilidade passada ou futura. Decisões financeiras envolvem riscos de mercado e são de responsabilidade exclusiva do usuário."
            : "No data, chart, ranking, macroeconomic indicator, or calculator output constitutes investment advice, a public offering, or a guarantee of past or future returns. Financial decisions carry market risk and remain solely the user's responsibility."}
        </p>
      </section>

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "2. Proveniência, atrasos e distinção entre séries" : "2. Provenance, delays, and series distinctions"}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-foreground">{isPt ? "Fontes oficiais e estatísticas:" : "Official statistical sources:"}</strong>{" "}
            {isPt
              ? "séries do Banco Central do Brasil (PTAX, SGS, IC-Br), IBGE, BEA, BLS, Eurostat, World Bank, EIA, SEC EDGAR, CVM, BIS e Frankfurter/BCE podem sofrer atrasos de publicação, revisões retroativas ou indisponibilidade temporária dos provedores."
              : "series from BCB (PTAX, SGS, IC-Br), IBGE, BEA, BLS, Eurostat, World Bank, EIA, SEC EDGAR, CVM, BIS, and Frankfurter/ECB may experience publication delays, retroactive revisions, or temporary upstream outages."}
          </li>
          <li>
            <strong className="text-foreground">{isPt ? "Referências indicativas e CFDs:" : "Indicative references and CFDs:"}</strong>{" "}
            {isPt
              ? "widgets TradingView exibem cotações atrasadas/indicativas somente para visualização; referências como FOREXCOM:SPX500, FOREXCOM:NSXUSD e FOREXCOM:DJI são contratos por diferença (CFDs) indicativos e não substituem os índices oficiais de bolsa."
              : "TradingView widgets display delayed/indicative display-only quotes; references such as FOREXCOM:SPX500, FOREXCOM:NSXUSD, and FOREXCOM:DJI are indicative CFDs and do not replace official exchange indices."}
          </li>
          <li>
            <strong className="text-foreground">{isPt ? "Simulações matemáticas:" : "Mathematical simulations:"}</strong>{" "}
            {isPt
              ? "as calculadoras financeiras utilizam aritmética decimal sobre os parâmetros fornecidos e regras tributárias de referência (como tabela regressiva de IR no Brasil), sem substituir apuração contábil, fiscal ou contratual de instituições financeiras."
              : "financial calculators apply decimal arithmetic to user-provided parameters and reference tax rules (such as Brazil's regressive income tax table) and do not replace formal accounting, tax, or contractual statements."}
          </li>
        </ul>
      </section>

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "3. Gratuidade e ausência de relação comercial paga" : "3. Free public access and absence of paid services"}
        </h2>
        <p>
          {isPt
            ? "O acesso ao Meridian é gratuito, sem assinatura, cobrança, gateway de pagamento ou comercialização de produtos financeiros. Por inexistir contratação onerosa, políticas de cancelamento pago e reembolso não se aplicam."
            : "Access to Meridian is free of charge, with no subscriptions, billing, payment gateways, or commercial sale of financial products. Because no paid contracting occurs, paid cancellation and refund policies do not apply."}
        </p>
      </section>

      <section className="financial-surface space-y-3 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-bold text-foreground">
          {isPt ? "4. Propriedade intelectual, licenças e privacidade" : "4. Intellectual property, licenses, and privacy"}
        </h2>
        <p>
          {isPt
            ? "O código-fonte do projeto é distribuído sob licença MIT, respeitando integralmente as licenças e restrições de cada provedor de dados e recurso visual listados em "
            : "The project source code is distributed under the MIT license, fully respecting the licenses and restrictions of every data provider and visual asset listed on "}
          <Link href="/sources" className="font-medium text-primary hover:underline">
            {isPt ? "Fontes e Licenças" : "Sources & Licenses"}
          </Link>
          {isPt ? ". O tratamento de dados locais e privacidade é regido pela " : ". Local data handling and privacy are governed by the "}
          <Link href="/privacy" className="font-medium text-primary hover:underline">
            {isPt ? "Política de Privacidade e Cookies" : "Privacy & Cookie Policy"}
          </Link>
          {"."}
        </p>
      </section>
    </div>
  );
}
