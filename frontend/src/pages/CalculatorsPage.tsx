import { FinancialSeriesChart } from "@/components/charts/FinancialSeriesChart";
import { SimulationElapsedChart } from "@/components/charts/SimulationElapsedChart";
import { CurrencyIdentity } from "@/components/currency/CurrencyIdentity";
import { PageHeader } from "@/components/portal/PageHeader";
import { BackendUnavailableBanner, ErrorCard } from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import { formatExchangeRate, formatMoney, formatPercent, formatUtcDate } from "@/utils/financialFormatters";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, Calculator as PageIcon } from "lucide-react";
import { useState } from "react";

type CalcTab = "compound" | "fixedIncome" | "compare" | "inflation" | "realReturn" | "intlPurchase";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getFallbackIpcaEndDate(): string {
  const now = new Date();
  // Last day of two months prior ensures a completed & published monthly IPCA window
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 0));
  return d.toISOString().slice(0, 10);
}

export default function CalculatorsPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const [tab, setTab] = useState<CalcTab>("compound");

  // 1. Compound Interest state
  const [ciPrincipal, setCiPrincipal] = useState("10000");
  const [ciMonthly, setCiMonthly] = useState("500");
  const [ciRate, setCiRate] = useState("12");
  const [ciPeriodicity, setCiPeriodicity] = useState<"Annual" | "Monthly">("Annual");
  const [ciTiming, setCiTiming] = useState<"EndOfPeriod" | "BeginningOfPeriod">("EndOfPeriod");
  const [ciMonths, setCiMonths] = useState(24);
  const ciMutation = useMutation({
    mutationFn: () =>
      platformApi.calculateCompoundInterest({
        initialPrincipal: ciPrincipal,
        monthlyContribution: ciMonthly,
        currency: "BRL",
        ratePercent: ciRate,
        ratePeriodicity: ciPeriodicity,
        months: ciMonths,
        contributionTiming: ciTiming,
      }),
  });

  // 2. Fixed Income state
  const [fiType, setFiType] = useState<"Prefixed" | "PostFixedCdi" | "InflationLinked">("PostFixedCdi");
  const [fiPrincipal, setFiPrincipal] = useState("10000");
  const [fiMonthly, setFiMonthly] = useState("0");
  const [fiMonths, setFiMonths] = useState(24);
  const [fiRate, setFiRate] = useState("100");
  const [fiBenchmark, setFiBenchmark] = useState("13.75");
  const [fiInflation, setFiInflation] = useState("4.5");
  const [fiTaxRegime, setFiTaxRegime] = useState<"BrazilRegressiveIr" | "Exempt" | "Custom">("BrazilRegressiveIr");
  const [fiCustomTax, setFiCustomTax] = useState("15");
  const [fiFee, setFiFee] = useState("0");
  const [fiStart, setFiStart] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  const [fiRedemption, setFiRedemption] = useState("");
  const [fiTiming, setFiTiming] = useState<"EndOfPeriod" | "BeginningOfPeriod">("EndOfPeriod");
  const fiMutation = useMutation({
    mutationFn: () =>
      platformApi.simulateFixedIncome({
        label: fiType,
        productType: fiType,
        currency: "BRL",
        initialPrincipal: fiPrincipal,
        monthlyContribution: fiMonthly,
        months: fiMonths,
        ratePercent: fiRate,
        benchmarkAnnualRatePercent: fiType === "PostFixedCdi" ? Number(fiBenchmark) : null,
        annualInflationRatePercent: fiType === "InflationLinked" ? Number(fiInflation) : null,
        taxRegime: fiTaxRegime,
        customTaxRatePercent: fiTaxRegime === "Custom" ? Number(fiCustomTax) : null,
        annualFeePercent: fiFee,
        startDate: fiStart,
        redemptionDate: fiRedemption || undefined,
        contributionTiming: fiTiming,
        instrument: "Custom",
        applyIof: fiTaxRegime !== "Exempt",
      }),
  });

  // 3. Comparison state
  const [cmpPrincipal, setCmpPrincipal] = useState("20000");
  const [cmpMonths, setCmpMonths] = useState(24);
  const [cmpMonthly, setCmpMonthly] = useState("0");
  const [cmpStart, setCmpStart] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  const [cmpCdiRate, setCmpCdiRate] = useState("13.75");
  const cmpMutation = useMutation({
    mutationFn: () =>
      platformApi.compareInvestments([
        {
          label: isPt ? "CDB 100% CDI (IR Regressivo)" : "CDB 100% CDI (Regressive IR)",
          productType: "PostFixedCdi",
          currency: "BRL",
          initialPrincipal: cmpPrincipal,
          monthlyContribution: cmpMonthly,
          startDate: cmpStart,
          months: cmpMonths,
          ratePercent: "100",
          instrument: "Cdb",
          benchmarkAnnualRatePercent: Number(cmpCdiRate),
          taxRegime: "BrazilRegressiveIr",
          annualFeePercent: "0",
        },
        {
          label: isPt ? "LCI/LCA 90% CDI (Isento IR)" : "LCI/LCA 90% CDI (Tax-Exempt)",
          productType: "PostFixedCdi",
          currency: "BRL",
          initialPrincipal: cmpPrincipal,
          monthlyContribution: cmpMonthly,
          startDate: cmpStart,
          months: cmpMonths,
          ratePercent: "90",
          instrument: "Lci",
          benchmarkAnnualRatePercent: Number(cmpCdiRate),
          taxRegime: "Exempt",
          annualFeePercent: "0",
        },
        {
          label: isPt ? "Tesouro Prefixado 12,5% a.a." : "Fixed-Rate Treasury 12.5% p.a.",
          productType: "Prefixed",
          currency: "BRL",
          initialPrincipal: cmpPrincipal,
          monthlyContribution: cmpMonthly,
          startDate: cmpStart,
          months: cmpMonths,
          ratePercent: "12.5",
          instrument: "Treasury",
          taxRegime: "BrazilRegressiveIr",
          annualFeePercent: "0.2",
        },
      ]),
  });

  // 4. Real IPCA Inflation Correction state
  const [infAmount, setInfAmount] = useState("1000");
  const [infStart, setInfStart] = useState("2024-01-01");
  const [infEnd, setInfEnd] = useState("");
  const [infValidationError, setInfValidationError] = useState<string | null>(null);
  const ipcaQuery = useQuery({
    queryKey: ["economics", "indicators"],
    queryFn: ({ signal }) => platformApi.getEconomicIndicators(signal),
    enabled: backendEnabled && tab === "inflation",
  });
  const latestIpcaDate = ipcaQuery.data?.find((item) => item.code === "BR_IPCA_MONTHLY")?.referenceDate;
  const fallbackIpcaEnd = getFallbackIpcaEndDate();
  const effectiveInfEnd = (infEnd || (latestIpcaDate && ISO_DATE_RE.test(latestIpcaDate) ? latestIpcaDate : "") || fallbackIpcaEnd).trim();
  const infMutation = useMutation({
    mutationFn: () =>
      platformApi.calculateInflation({
        amount: infAmount,
        currency: "BRL",
        startDate: infStart.trim(),
        endDate: effectiveInfEnd,
      }),
  });

  const handleCalculateInflation = () => {
    const start = infStart.trim();
    const end = effectiveInfEnd;
    const amt = Number(infAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setInfValidationError(isPt ? "Informe um valor original positivo." : "Enter a positive original amount.");
      return;
    }
    if (!ISO_DATE_RE.test(start) || !ISO_DATE_RE.test(end)) {
      setInfValidationError(
        isPt
          ? "As datas inicial e final devem seguir o formato ISO AAAA-MM-DD."
          : "Start and end dates must follow ISO format YYYY-MM-DD."
      );
      return;
    }
    if (start > end) {
      setInfValidationError(
        isPt
          ? "A data inicial não pode ser posterior à data final."
          : "Start date cannot be later than end date."
      );
      return;
    }
    setInfValidationError(null);
    infMutation.mutate();
  };

  // 5. Real Return (Fisher)
  const [rrNominal, setRrNominal] = useState("13.5");
  const [rrInflation, setRrInflation] = useState("4.5");
  const rrMutation = useMutation({
    mutationFn: () =>
      platformApi.calculateRealReturn({
        nominalReturnPercent: rrNominal,
        inflationPercent: rrInflation,
      }),
  });

  // 6. International Purchase — Current statutory Brazil IOF rate: 3.5% (Decreto nº 12.499/2025)
  const [ipAmount, setIpAmount] = useState("250");
  const [ipCurrency, setIpCurrency] = useState("USD");
  const [ipSpread, setIpSpread] = useState("4.0");
  const [ipFee, setIpFee] = useState("0");
  const [ipTax, setIpTax] = useState("3.5");
  const ipMutation = useMutation({
    mutationFn: () =>
      platformApi.calculateInternationalPurchase({
        foreignAmount: ipAmount,
        foreignCurrency: ipCurrency,
        targetCurrency: "BRL",
        spreadPercent: ipSpread,
        fixedFee: ipFee,
        percentageFeePercent: "0",
        taxPercent: ipTax,
      }),
  });

  const tabs: Array<{ id: CalcTab; label: string }> = [
    { id: "compound", label: t.calculators.tabs.compound },
    { id: "fixedIncome", label: t.calculators.tabs.fixedIncome },
    { id: "compare", label: t.calculators.tabs.compare },
    { id: "inflation", label: t.calculators.tabs.inflation },
    { id: "realReturn", label: t.calculators.tabs.realReturn },
    { id: "intlPurchase", label: t.calculators.tabs.intlPurchase },
  ];

  return (
    <div className="intelligence-page page-calculators">
      <PageHeader title={t.calculators.title} description={t.calculators.subtitle} eyebrow={isPt ? "Laboratório financeiro" : "Financial laboratory"} icon={PageIcon} />

      <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-foreground">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span>{t.simulationDisclaimer}</span>
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : (
        <>
          <div role="tablist" className="module-tabs">
            {tabs.map((item) => (
              <button
                key={item.id}
                role="tab"
                aria-selected={tab === item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${tab === item.id
                    ? "bg-primary text-primary-foreground"
                    : "border border-border/60 bg-card/70 text-muted-foreground hover:text-foreground"
                  }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="calculator-content">
            {tab === "compound" && (
              <div className="calculator-workspace"><section className="financial-surface calculator-parameters"><div className="calculator-fields">
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">
                    {isPt ? "Capital inicial (R$)" : "Initial principal (BRL)"}
                  </span>
                  <input value={ciPrincipal} onChange={(e) => setCiPrincipal(e.target.value)} type="number" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">
                    {isPt ? "Aporte mensal (R$)" : "Monthly contribution (BRL)"}
                  </span>
                  <input value={ciMonthly} onChange={(e) => setCiMonthly(e.target.value)} type="number" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Taxa (%)" : "Rate (%)"}</span>
                  <input value={ciRate} onChange={(e) => setCiRate(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Periodicidade" : "Periodicity"}</span>
                  <select value={ciPeriodicity} onChange={(e) => setCiPeriodicity(e.target.value as "Annual" | "Monthly")} className="control-select w-full">
                    <option value="Annual">{isPt ? "Anual (% a.a.)" : "Annual (% p.a.)"}</option>
                    <option value="Monthly">{isPt ? "Mensal (% a.m.)" : "Monthly (% p.m.)"}</option>
                  </select>
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Momento do aporte" : "Contribution timing"}</span>
                  <select value={ciTiming} onChange={(e) => setCiTiming(e.target.value as "EndOfPeriod" | "BeginningOfPeriod")} className="control-select w-full">
                    <option value="EndOfPeriod">{isPt ? "Fim do período" : "End of period"}</option>
                    <option value="BeginningOfPeriod">{isPt ? "Início do período" : "Beginning of period"}</option>
                  </select>
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Prazo (meses)" : "Horizon (months)"}</span>
                  <input value={ciMonths} onChange={(e) => setCiMonths(Number(e.target.value))} type="number" min={1} max={1200} className="control-input w-full" />
                </label>
              </div>
                <button type="button" onClick={() => ciMutation.mutate()} className="action-button action-primary">
                  {t.calculators.calculate}
                </button>
                {ciMutation.error && <ErrorCard message={(ciMutation.error as Error).message} />}</section><section className="financial-surface calculator-results" aria-live="polite">{!ciMutation.data && <div className="calculator-ready"><PageIcon size={30} aria-hidden="true" /><h2>{isPt ? "Seu próximo cenário" : "Your next scenario"}</h2><p>{isPt ? "Ajuste os parâmetros e calcule para explorar o resultado, a evolução e as premissas." : "Set the parameters and calculate to explore the result, evolution and assumptions."}</p></div>}{ciMutation.data && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt ? "Total Investido" : "Total Invested"}
                        </p>
                        <p className="mt-1 text-xl font-bold tabular-nums">
                          {formatMoney(ciMutation.data.totalContributed, ciMutation.data.currency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt ? "Juros Acumulados" : "Accumulated Interest"}
                        </p>
                        <p className="mt-1 text-xl font-bold tabular-nums text-positive">
                          {formatMoney(ciMutation.data.totalInterest, ciMutation.data.currency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt ? "Montante Final" : "Final Balance"}
                        </p>
                        <p className="mt-1 text-xl font-bold tabular-nums">
                          {formatMoney(ciMutation.data.finalBalance, ciMutation.data.currency, language)}
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {isPt
                        ? `Taxa efetiva: ${formatPercent(ciMutation.data.effectiveAnnualRatePercent, language, 2)} a.a. (${formatPercent(ciMutation.data.effectiveMonthlyRatePercent, language, 4)} a.m.)`
                        : `Effective rate: ${formatPercent(ciMutation.data.effectiveAnnualRatePercent, language, 2)} p.a. (${formatPercent(ciMutation.data.effectiveMonthlyRatePercent, language, 4)} p.m.)`}
                    </p>
                    <SimulationElapsedChart
                      title={
                        isPt
                          ? `Evolução Patrimonial Simulada (${ciMutation.data.months} meses decorridos)`
                          : `Simulated Balance Evolution (${ciMutation.data.months} elapsed months)`
                      }
                      subtitle={
                        isPt
                          ? "Projeção determinística com capitalização mensal (eixo horizontal em meses decorridos 0..N)."
                          : "Deterministic monthly compounding projection (X-axis in elapsed months 0..N)."
                      }
                      points={ciMutation.data.evolution}
                      currency={ciMutation.data.currency}
                    />
                  </div>
                )}</section></div>
            )}

            {tab === "fixedIncome" && (
              <div className="calculator-workspace"><section className="financial-surface calculator-parameters"><div className="calculator-fields">
                <label className="text-xs space-y-1">
                  <span>{isPt ? "Data inicial (liquidação)" : "Start date (settlement)"}</span>
                  <input type="date" value={fiStart} onChange={(e) => setFiStart(e.target.value)} className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span>{isPt ? "Resgate (opcional, dentro do prazo)" : "Redemption (optional, within horizon)"}</span>
                  <input type="date" value={fiRedemption} onChange={(e) => setFiRedemption(e.target.value)} className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span>{isPt ? "Momento do aporte" : "Contribution timing"}</span>
                  <select value={fiTiming} onChange={(e) => setFiTiming(e.target.value as typeof fiTiming)} className="control-select w-full">
                    <option value="EndOfPeriod">{isPt ? "Fim do período" : "End of period"}</option>
                    <option value="BeginningOfPeriod">{isPt ? "Início do período" : "Beginning of period"}</option>
                  </select>
                </label>
              </div>
                <p className="text-xs text-muted-foreground">{isPt
                  ? "Simulação genérica para pessoa física residente no Brasil, sem cupons ou marcação a mercado. Datas são de liquidação; sem resgate informado, usa data inicial + meses reais. Retorno constante ACT/365F; CDI equivalente a 252 dias úteis, projetado em dias corridos (aproximação). Aportes em fim de mês seguem o calendário. IOF e IR são apurados por lote; taxas sobre saldo bruto diário, pagas no resgate, sem dedução do IR. Não reproduz todos os produtos, carências ou isenções de custódia."
                  : "Generic simulation for a Brazilian resident individual, without coupons or mark-to-market. Dates are settlement dates; omitted redemption uses start + calendar months. Constant ACT/365F yield; CDI uses a 252-business-day equivalent projected over calendar days (approximation). Deposits follow actual month ends. Each lot has its own IOF and IR; fees accrue on daily gross balance, paid at redemption without IR deduction. Product lockups and custody exemptions are not fully modeled."}</p>
                <div className="calculator-fields">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Indexador" : "Product type"}</span>
                    <select value={fiType} onChange={(e) => setFiType(e.target.value as typeof fiType)} className="control-select w-full">
                      <option value="Prefixed">{isPt ? "Prefixado (% a.a.)" : "Prefixed (% p.a.)"}</option>
                      <option value="PostFixedCdi">{isPt ? "Pós-fixado (% do CDI)" : "Post-fixed (% of CDI)"}</option>
                      <option value="InflationLinked">{isPt ? "IPCA + Spread (% a.a.)" : "IPCA + Spread (% p.a.)"}</option>
                    </select>
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Aporte inicial (R$)" : "Initial deposit (BRL)"}</span>
                    <input value={fiPrincipal} onChange={(e) => setFiPrincipal(e.target.value)} type="number" className="control-input w-full" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Aporte mensal (R$)" : "Monthly deposit (BRL)"}</span>
                    <input value={fiMonthly} onChange={(e) => setFiMonthly(e.target.value)} type="number" className="control-input w-full" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Prazo (meses)" : "Term (months)"}</span>
                    <input value={fiMonths} onChange={(e) => setFiMonths(Number(e.target.value))} type="number" min={1} max={1200} className="control-input w-full" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Taxa / % CDI / Spread" : "Rate / % CDI / Spread"}</span>
                    <input value={fiRate} onChange={(e) => setFiRate(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                  </label>
                  {fiType === "PostFixedCdi" && (
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">{isPt ? "CDI anual estimado (%)" : "Estimated annual CDI (%)"}</span>
                      <input value={fiBenchmark} onChange={(e) => setFiBenchmark(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                    </label>
                  )}
                  {fiType === "InflationLinked" && (
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">{isPt ? "Inflação anual estimada (%)" : "Estimated annual inflation (%)"}</span>
                      <input value={fiInflation} onChange={(e) => setFiInflation(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                    </label>
                  )}
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Tributação" : "Tax regime"}</span>
                    <select value={fiTaxRegime} onChange={(e) => setFiTaxRegime(e.target.value as typeof fiTaxRegime)} className="control-select w-full">
                      <option value="BrazilRegressiveIr">{isPt ? "IR Regressivo (Lei 11.033/04)" : "Brazil Regressive IR (Law 11.033/04)"}</option>
                      <option value="Exempt">{isPt ? "Isento (LCI/LCA/CRI/CRA)" : "Tax-Exempt (LCI/LCA/CRI/CRA)"}</option>
                      <option value="Custom">{isPt ? "Alíquota personalizada" : "Custom tax rate"}</option>
                    </select>
                  </label>
                  {fiTaxRegime === "Custom" && (
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">{isPt ? "Alíquota IR (%)" : "Custom tax (%)"}</span>
                      <input value={fiCustomTax} onChange={(e) => setFiCustomTax(e.target.value)} type="number" step="0.5" className="control-input w-full" />
                    </label>
                  )}
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Taxa custódia/adm (% a.a.)" : "Custody/admin fee (% p.a.)"}</span>
                    <input value={fiFee} onChange={(e) => setFiFee(e.target.value)} type="number" step="0.05" className="control-input w-full" />
                  </label>
                </div>
                <button type="button" onClick={() => fiMutation.mutate()} className="action-button action-primary">
                  {t.calculators.calculate}
                </button>
                {fiMutation.error && <ErrorCard message={(fiMutation.error as Error).message} />}</section><section className="financial-surface calculator-results" aria-live="polite">{!fiMutation.data && <div className="calculator-ready"><PageIcon size={30} aria-hidden="true" /><h2>{isPt ? "Seu próximo cenário" : "Your next scenario"}</h2><p>{isPt ? "Ajuste os parâmetros e calcule para explorar o resultado, a evolução e as premissas." : "Set the parameters and calculate to explore the result, evolution and assumptions."}</p></div>}{fiMutation.data && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">{isPt ? "Saldo Bruto" : "Gross Balance"}</p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatMoney(fiMutation.data.grossFinalBalance, fiMutation.data.currency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt
                            ? `IR Estimado (média ponderada ${formatPercent(fiMutation.data.appliedTaxRatePercent, language, 2)})`
                            : `Estimated IR (weighted ${formatPercent(fiMutation.data.appliedTaxRatePercent, language, 2)})`}
                        </p>
                        <p className="mt-1 text-lg font-bold tabular-nums text-warning">
                          {formatMoney(fiMutation.data.estimatedTax, fiMutation.data.currency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                        <p className="text-xs text-muted-foreground">{isPt ? "Saldo Líquido" : "Net Balance"}</p>
                        <p className="mt-1 text-lg font-bold tabular-nums text-positive">
                          {formatMoney(fiMutation.data.netFinalBalance, fiMutation.data.currency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">{isPt ? "Retorno Líquido" : "Net Return"}</p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatPercent(fiMutation.data.netReturnPercent, language, 2)}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">{formatUtcDate(fiMutation.data.startDate, language, "medium")} → {formatUtcDate(fiMutation.data.redemptionDate, language, "medium")} · {fiMutation.data.calendarDays} {isPt ? "dias corridos" : "calendar days"} · IOF: {formatMoney(fiMutation.data.estimatedIof, fiMutation.data.currency, language)} · {isPt ? "Taxas" : "Fees"}: {formatMoney(fiMutation.data.estimatedFees, fiMutation.data.currency, language)}</p>
                    <details className="text-xs">
                      <summary className="cursor-pointer font-medium text-foreground">{isPt ? "Aplicações e tributos por lote" : "Applications and taxes by lot"}</summary>
                      <div className="overflow-x-auto"><table className="w-full text-left">
                        <thead><tr>{[isPt ? "Aplicação" : "Application", isPt ? "Dias" : "Days", isPt ? "Principal" : "Principal", "IR %", "IR", "IOF", isPt ? "Líquido" : "Net"].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
                        <tbody>{fiMutation.data.lots?.map((lot, index) => <tr key={index}>
                          <td className="p-2">{formatUtcDate(lot.applicationDate, language, "short")}</td><td>{lot.holdingDays}</td>
                          <td>{formatMoney(lot.principal, fiMutation.data.currency, language)}</td><td>{formatPercent(lot.taxRatePercent, language, 1)}</td>
                          <td>{formatMoney(lot.incomeTax, fiMutation.data.currency, language)}</td><td>{formatMoney(lot.iof, fiMutation.data.currency, language)}</td><td>{formatMoney(lot.netBalance, fiMutation.data.currency, language)}</td>
                        </tr>)}</tbody>
                      </table></div>
                    </details>
                    <SimulationElapsedChart
                      title={
                        isPt
                          ? `Evolução Renda Fixa (${fiMutation.data.months} meses decorridos)`
                          : `Fixed Income Evolution (${fiMutation.data.months} elapsed months)`
                      }
                      subtitle={
                        isPt
                          ? "Saldo líquido em resgates hipotéticos por ponto; IOF e IR por lote. Último ponto parcial quando o resgate antecede o aniversário mensal."
                          : "Net balance on hypothetical redemption at each point; per-lot IOF and IR. Last point may represent a partial month."
                      }
                      points={fiMutation.data.evolution}
                      currency={fiMutation.data.currency}
                    />
                  </div>
                )}</section></div>
            )}

            {tab === "compare" && (
              <div className="calculator-workspace"><section className="financial-surface calculator-parameters"><div className="calculator-fields">
                <label className="text-xs space-y-1"><span>{isPt ? "Data inicial (liquidação)" : "Start date (settlement)"}</span><input type="date" value={cmpStart} onChange={(e) => setCmpStart(e.target.value)} className="control-input w-full" /></label>
                <label className="text-xs space-y-1"><span>{isPt ? "Aporte mensal (R$)" : "Monthly deposit (BRL)"}</span><input type="number" value={cmpMonthly} onChange={(e) => setCmpMonthly(e.target.value)} className="control-input w-full" /></label>
              </div>
                <p className="text-xs text-muted-foreground">{isPt ? "Mesma engine e premissas da renda fixa: ACT/365F, taxas constantes, aportes no fim do mês, tributação por lote; LCI/LCA isenta para pessoa física. Comparação ilustrativa sem cupons, carências ou marcação a mercado." : "Same fixed-income engine and assumptions: ACT/365F, constant rates, month-end deposits, per-lot tax; LCI/LCA exempt for resident individuals. Illustrative comparison without coupons, lockups or mark-to-market."}</p>
                <div className="calculator-fields">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Valor inicial (R$)" : "Initial amount (BRL)"}</span>
                    <input value={cmpPrincipal} onChange={(e) => setCmpPrincipal(e.target.value)} type="number" className="control-input w-full" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "Prazo (meses)" : "Term (months)"}</span>
                    <input value={cmpMonths} onChange={(e) => setCmpMonths(Number(e.target.value))} type="number" className="control-input w-full" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">{isPt ? "CDI base (% a.a.)" : "Base CDI (% p.a.)"}</span>
                    <input value={cmpCdiRate} onChange={(e) => setCmpCdiRate(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                  </label>
                </div>
                <button type="button" onClick={() => cmpMutation.mutate()} className="action-button action-primary">
                  {t.calculators.calculate}
                </button>
                {cmpMutation.error && <ErrorCard message={(cmpMutation.error as Error).message} />}</section><section className="financial-surface calculator-results" aria-live="polite">{!cmpMutation.data && <div className="calculator-ready"><PageIcon size={30} aria-hidden="true" /><h2>{isPt ? "Seu próximo cenário" : "Your next scenario"}</h2><p>{isPt ? "Ajuste os parâmetros e calcule para explorar o resultado, a evolução e as premissas." : "Set the parameters and calculate to explore the result, evolution and assumptions."}</p></div>}{cmpMutation.data && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border/60 text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-4">{isPt ? "Cenário" : "Scenario"}</th>
                          <th className="py-2 pr-4">{isPt ? "Bruto" : "Gross"}</th>
                          <th className="py-2 pr-4">{isPt ? "IR" : "Tax"}</th>
                          <th className="py-2 pr-4">{isPt ? "Taxas" : "Fees"}</th>
                          <th className="py-2 pr-4">{isPt ? "Líquido" : "Net"}</th>
                          <th className="py-2">{isPt ? "Retorno Líq." : "Net Return"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {cmpMutation.data.scenarios.map((s) => (
                          <tr key={s.label} className={s.label === cmpMutation.data.bestNetScenarioLabel ? "bg-emerald-500/10" : ""}>
                            <td className="py-2.5 pr-4 font-semibold">{s.label}</td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums">{formatMoney(s.grossFinalBalance, s.currency, language)}</td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums">{formatMoney(Number(s.estimatedTax) + Number(s.estimatedIof ?? 0), s.currency, language)}</td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums">{formatMoney(s.estimatedFees, s.currency, language)}</td>
                            <td className="py-2.5 pr-4 font-mono tabular-nums font-bold text-positive">
                              {formatMoney(s.netFinalBalance, s.currency, language)}
                            </td>
                            <td className="py-2.5 font-mono tabular-nums">{formatPercent(s.netReturnPercent, language, 2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}</section></div>
            )}

            {tab === "inflation" && (
              <div className="calculator-workspace"><section className="financial-surface calculator-parameters"><div className="calculator-fields">
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Valor original (R$)" : "Original amount (BRL)"}</span>
                  <input value={infAmount} onChange={(e) => setInfAmount(e.target.value)} type="number" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Data inicial" : "Start date"}</span>
                  <input value={infStart} onChange={(e) => setInfStart(e.target.value)} type="date" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Data final" : "End date"}</span>
                  <input value={effectiveInfEnd} onChange={(e) => setInfEnd(e.target.value)} type="date" className="control-input w-full" />
                </label>
              </div>
                <button
                  type="button"
                  onClick={handleCalculateInflation}
                  disabled={infMutation.isPending}
                  className="action-button action-primary"
                >
                  {t.calculators.calculate}
                </button>
                {infValidationError && <ErrorCard message={infValidationError} />}
                {infMutation.error && <ErrorCard message={(infMutation.error as Error).message} />}</section><section className="financial-surface calculator-results" aria-live="polite">{!infMutation.data && <div className="calculator-ready"><PageIcon size={30} aria-hidden="true" /><h2>{isPt ? "Seu próximo cenário" : "Your next scenario"}</h2><p>{isPt ? "Ajuste os parâmetros e calcule para explorar o resultado, a evolução e as premissas." : "Set the parameters and calculate to explore the result, evolution and assumptions."}</p></div>}{infMutation.data && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt ? "Valor Corrigido (IPCA)" : "Inflation-Adjusted Value (IPCA)"}
                        </p>
                        <p className="mt-1 text-xl font-bold tabular-nums">
                          {formatMoney(infMutation.data.correctedAmount, infMutation.data.currency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt
                            ? `Inflação Acumulada (${infMutation.data.monthsCount} meses)`
                            : `Accumulated Inflation (${infMutation.data.monthsCount} months)`}
                        </p>
                        <p className="mt-1 text-xl font-bold tabular-nums">
                          {formatPercent(infMutation.data.accumulatedInflationPercent, language, 2)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt ? "Poder de Compra Remanescente" : "Remaining Purchasing Power"}
                        </p>
                        <p className="mt-1 text-xl font-bold tabular-nums">
                          {formatPercent(infMutation.data.purchasingPowerRemainingPercent, language, 2)}
                        </p>
                      </div>
                    </div>
                    <FinancialSeriesChart
                      solid
                      title={
                        isPt
                          ? `Correção Monetária via IPCA Oficial (${infMutation.data.sourceProvider})`
                          : `Monetary Correction via Official IPCA (${infMutation.data.sourceProvider})`
                      }
                      seriesLabel={isPt ? "Valor corrigido (IPCA)" : "Inflation-adjusted value (IPCA)"}
                      points={infMutation.data.series.map((p) => ({
                        time: p.referenceDate,
                        value: Number(p.correctedAmount),
                      }))}
                      disableSma
                    />
                  </div>
                )}</section></div>
            )}

            {tab === "realReturn" && (
              <div className="calculator-workspace"><section className="financial-surface calculator-parameters"><div className="calculator-fields">
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">
                    {isPt ? "Rentabilidade Nominal (%)" : "Nominal Return (%)"}
                  </span>
                  <input value={rrNominal} onChange={(e) => setRrNominal(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">
                    {isPt ? "Inflação do Período (%)" : "Period Inflation (%)"}
                  </span>
                  <input value={rrInflation} onChange={(e) => setRrInflation(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                </label>
              </div>
                <button type="button" onClick={() => rrMutation.mutate()} className="action-button action-primary">
                  {t.calculators.calculate}
                </button>
                {rrMutation.error && <ErrorCard message={(rrMutation.error as Error).message} />}</section><section className="financial-surface calculator-results" aria-live="polite">{!rrMutation.data && <div className="calculator-ready"><PageIcon size={30} aria-hidden="true" /><h2>{isPt ? "Seu próximo cenário" : "Your next scenario"}</h2><p>{isPt ? "Ajuste os parâmetros e calcule para explorar o resultado, a evolução e as premissas." : "Set the parameters and calculate to explore the result, evolution and assumptions."}</p></div>}{rrMutation.data && (
                  <div className="rounded-xl border border-primary/40 bg-primary/10 p-5">
                    <p className="text-xs text-muted-foreground">
                      {isPt ? "Rentabilidade Real (Equação de Fisher)" : "Real Return (Fisher Equation)"}
                    </p>
                    <p className="mt-1 text-3xl font-bold tabular-nums text-positive">
                      {formatPercent(rrMutation.data.realReturnPercent, language, 2)}
                    </p>
                    <p className="mt-2 font-mono text-xs text-muted-foreground">{rrMutation.data.formula}</p>
                  </div>
                )}</section></div>
            )}

            {tab === "intlPurchase" && (
              <div className="calculator-workspace"><section className="financial-surface calculator-parameters"><div className="calculator-fields">
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Valor estrangeiro" : "Foreign amount"}</span>
                  <input value={ipAmount} onChange={(e) => setIpAmount(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Moeda" : "Currency"}</span>
                  <select value={ipCurrency} onChange={(e) => setIpCurrency(e.target.value)} className="control-select w-full">
                    {["USD", "EUR", "GBP", "CAD", "CHF"].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Spread bancário (%)" : "Bank spread (%)"}</span>
                  <input value={ipSpread} onChange={(e) => setIpSpread(e.target.value)} type="number" step="0.1" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Tarifa fixa (R$)" : "Fixed fee (BRL)"}</span>
                  <input value={ipFee} onChange={(e) => setIpFee(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-muted-foreground">{isPt ? "Tributo / IOF (%)" : "Tax / IOF (%)"}</span>
                  <input value={ipTax} onChange={(e) => setIpTax(e.target.value)} type="number" step="0.01" className="control-input w-full" />
                </label>
              </div>
                <p className="text-[11px] text-muted-foreground">
                  {isPt
                    ? "Referência legal vigente: IOF de 3,5% sobre compras internacionais em cartão (Decreto nº 12.499/2025, alterando o Decreto nº 6.306/2007). Parâmetro editável."
                    : "Current Brazil statutory reference: 3.5% IOF on international card purchases (Decree 12.499/2025). Editable parameter."}
                </p>
                <button type="button" onClick={() => ipMutation.mutate()} className="action-button action-primary">
                  {t.calculators.calculate}
                </button>
                {ipMutation.error && <ErrorCard message={(ipMutation.error as Error).message} />}</section><section className="financial-surface calculator-results" aria-live="polite">{!ipMutation.data && <div className="calculator-ready"><PageIcon size={30} aria-hidden="true" /><h2>{isPt ? "Seu próximo cenário" : "Your next scenario"}</h2><p>{isPt ? "Ajuste os parâmetros e calcule para explorar o resultado, a evolução e as premissas." : "Set the parameters and calculate to explore the result, evolution and assumptions."}</p></div>}{ipMutation.data && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <CurrencyIdentity code={ipMutation.data.foreignCurrency} />
                      <span>→</span>
                      <CurrencyIdentity code={ipMutation.data.targetCurrency} />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-border bg-background p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt
                            ? `Conversão Base (taxa ${formatExchangeRate(ipMutation.data.baseExchangeRate, language)})`
                            : `Base Conversion (rate ${formatExchangeRate(ipMutation.data.baseExchangeRate, language)})`}
                        </p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatMoney(ipMutation.data.baseConvertedAmount, ipMutation.data.targetCurrency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-4">
                        <p className="text-xs text-muted-foreground">{isPt ? "Custo de Spread" : "Spread Cost"}</p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatMoney(ipMutation.data.spreadCost, ipMutation.data.targetCurrency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt
                            ? `Tributo / IOF (${formatPercent(ipMutation.data.taxPercent, language, 2)})`
                            : `Tax / IOF (${formatPercent(ipMutation.data.taxPercent, language, 2)})`}
                        </p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatMoney(ipMutation.data.taxCost, ipMutation.data.targetCurrency, language)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                        <p className="text-xs text-muted-foreground">
                          {isPt
                            ? `Custo Total (CET ${formatExchangeRate(ipMutation.data.allInEffectiveRate, language)})`
                            : `Total Cost (All-in ${formatExchangeRate(ipMutation.data.allInEffectiveRate, language)})`}
                        </p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatMoney(ipMutation.data.totalCost, ipMutation.data.targetCurrency, language)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}</section></div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
