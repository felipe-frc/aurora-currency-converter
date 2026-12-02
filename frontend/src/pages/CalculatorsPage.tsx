import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { FinancialSeriesChart } from "@/components/charts/FinancialSeriesChart";
import { BackendUnavailableBanner, ErrorCard } from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";

type CalcTab = "compound" | "fixedIncome" | "compare" | "inflation" | "realReturn" | "intlPurchase";

export default function CalculatorsPage() {
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const [tab, setTab] = useState<CalcTab>("compound");

  // Compound Interest state
  const [ciPrincipal, setCiPrincipal] = useState("10000");
  const [ciMonthly, setCiMonthly] = useState("500");
  const [ciRate, setCiRate] = useState("12");
  const [ciPeriodicity, setCiPeriodicity] = useState<"Annual" | "Monthly">("Annual");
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
      }),
  });

  // Fixed Income state
  const [fiType, setFiType] = useState<"Prefixed" | "PostFixedCdi" | "InflationLinked">("PostFixedCdi");
  const [fiPrincipal, setFiPrincipal] = useState("10000");
  const [fiMonthly, setFiMonthly] = useState("0");
  const [fiMonths, setFiMonths] = useState(24);
  const [fiRate, setFiRate] = useState("100");
  const [fiBenchmark, setFiBenchmark] = useState("13.25");
  const [fiInflation, setFiInflation] = useState("4.5");
  const [fiTaxRegime, setFiTaxRegime] = useState<"BrazilRegressiveIr" | "Exempt" | "Custom">("BrazilRegressiveIr");
  const [fiFee, setFiFee] = useState("0");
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
        annualFeePercent: fiFee,
      }),
  });

  // Comparison state
  const [cmpPrincipal, setCmpPrincipal] = useState("20000");
  const [cmpMonths, setCmpMonths] = useState(24);
  const [cmpCdiRate, setCmpCdiRate] = useState("13.25");
  const cmpMutation = useMutation({
    mutationFn: () =>
      platformApi.compareInvestments([
        {
          label: "CDB 100% CDI (IR Regressivo)",
          productType: "PostFixedCdi",
          currency: "BRL",
          initialPrincipal: cmpPrincipal,
          monthlyContribution: "0",
          months: cmpMonths,
          ratePercent: "100",
          benchmarkAnnualRatePercent: Number(cmpCdiRate),
          taxRegime: "BrazilRegressiveIr",
          annualFeePercent: "0",
        },
        {
          label: "LCI/LCA 90% CDI (Isento IR)",
          productType: "PostFixedCdi",
          currency: "BRL",
          initialPrincipal: cmpPrincipal,
          monthlyContribution: "0",
          months: cmpMonths,
          ratePercent: "90",
          benchmarkAnnualRatePercent: Number(cmpCdiRate),
          taxRegime: "Exempt",
          annualFeePercent: "0",
        },
        {
          label: "Tesouro Prefixado 12.5% a.a.",
          productType: "Prefixed",
          currency: "BRL",
          initialPrincipal: cmpPrincipal,
          monthlyContribution: "0",
          months: cmpMonths,
          ratePercent: "12.5",
          taxRegime: "BrazilRegressiveIr",
          annualFeePercent: "0.2",
        },
      ]),
  });

  // Real IPCA Inflation Correction state
  const [infAmount, setInfAmount] = useState("1000");
  const [infStart, setInfStart] = useState("2023-01-01");
  const [infEnd, setInfEnd] = useState(new Date().toISOString().slice(0, 10));
  const infMutation = useMutation({
    mutationFn: () =>
      platformApi.calculateInflation({
        amount: infAmount,
        currency: "BRL",
        startDate: infStart,
        endDate: infEnd,
      }),
  });

  // Real Return (Fisher)
  const [rrNominal, setRrNominal] = useState("13.5");
  const [rrInflation, setRrInflation] = useState("4.5");
  const rrMutation = useMutation({
    mutationFn: () =>
      platformApi.calculateRealReturn({
        nominalReturnPercent: rrNominal,
        inflationPercent: rrInflation,
      }),
  });

  // International Purchase
  const [ipAmount, setIpAmount] = useState("250");
  const [ipCurrency, setIpCurrency] = useState("USD");
  const [ipSpread, setIpSpread] = useState("4.0");
  const [ipFee, setIpFee] = useState("0");
  const [ipTax, setIpTax] = useState("3.38");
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

  const baseYear = new Date().getUTCFullYear();
  const monthToIso = (m: number) => {
    const d = new Date(Date.UTC(baseYear, m, 1));
    return d.toISOString().slice(0, 10);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.calculators.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.calculators.subtitle}</p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-foreground">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <span>{t.simulationDisclaimer}</span>
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : (
        <>
          <div role="tablist" className="flex flex-wrap gap-2">
            {tabs.map((item) => (
              <button
                key={item.id}
                role="tab"
                aria-selected={tab === item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? "bg-primary text-primary-foreground"
                    : "border border-border/60 bg-card/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-border/60 bg-card/70 p-6 backdrop-blur-md space-y-5">
            {tab === "compound" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Capital inicial (BRL)</span>
                    <input value={ciPrincipal} onChange={(e) => setCiPrincipal(e.target.value)} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Aporte mensal (BRL)</span>
                    <input value={ciMonthly} onChange={(e) => setCiMonthly(e.target.value)} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Taxa (%)</span>
                    <input value={ciRate} onChange={(e) => setCiRate(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Periodicidade</span>
                    <select value={ciPeriodicity} onChange={(e) => setCiPeriodicity(e.target.value as "Annual" | "Monthly")} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                      <option value="Annual">Anual (% a.a.)</option>
                      <option value="Monthly">Mensal (% a.m.)</option>
                    </select>
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Prazo (meses)</span>
                    <input value={ciMonths} onChange={(e) => setCiMonths(Number(e.target.value))} type="number" min={1} max={1200} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                </div>
                <button type="button" onClick={() => ciMutation.mutate()} className="rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
                  {t.calculators.calculate}
                </button>
                {ciMutation.error && <ErrorCard message={(ciMutation.error as Error).message} />}
                {ciMutation.data && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">Total Investido</p>
                        <p className="mt-1 text-xl font-bold tabular-nums">{ciMutation.data.totalContributed} BRL</p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">Juros Acumulados</p>
                        <p className="mt-1 text-xl font-bold tabular-nums text-emerald-500">{ciMutation.data.totalInterest} BRL</p>
                      </div>
                      <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                        <p className="text-xs text-muted-foreground">Montante Final</p>
                        <p className="mt-1 text-xl font-bold tabular-nums">{ciMutation.data.finalBalance} BRL</p>
                      </div>
                    </div>
                    <FinancialSeriesChart
                      title={
                        language === "pt-BR"
                          ? `Evolução Patrimonial Simulada (${ciMutation.data.months} meses decorridos)`
                          : `Simulated Balance Evolution (${ciMutation.data.months} elapsed months)`
                      }
                      points={ciMutation.data.evolution.map((p) => ({
                        time: monthToIso(p.month),
                        value: Number(p.balance),
                      }))}
                      unit={
                        language === "pt-BR"
                          ? "Projeção determinística com capitalização mensal e aportes no fim do período (eixo em meses decorridos)."
                          : ciMutation.data.methodologyNote
                      }
                      disableSma
                    />
                  </div>
                )}
              </>
            )}

            {tab === "fixedIncome" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Indexador</span>
                    <select value={fiType} onChange={(e) => setFiType(e.target.value as typeof fiType)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                      <option value="Prefixed">Prefixado (% a.a.)</option>
                      <option value="PostFixedCdi">Pós-fixado (% do CDI)</option>
                      <option value="InflationLinked">IPCA + Spread (% a.a.)</option>
                    </select>
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Aporte inicial (BRL)</span>
                    <input value={fiPrincipal} onChange={(e) => setFiPrincipal(e.target.value)} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Aporte mensal (BRL)</span>
                    <input value={fiMonthly} onChange={(e) => setFiMonthly(e.target.value)} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Prazo (meses)</span>
                    <input value={fiMonths} onChange={(e) => setFiMonths(Number(e.target.value))} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Taxa / % CDI / Spread</span>
                    <input value={fiRate} onChange={(e) => setFiRate(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  {fiType === "PostFixedCdi" && (
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">CDI anual estimado (%)</span>
                      <input value={fiBenchmark} onChange={(e) => setFiBenchmark(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                    </label>
                  )}
                  {fiType === "InflationLinked" && (
                    <label className="text-xs space-y-1">
                      <span className="text-muted-foreground">Inflação anual estimada (%)</span>
                      <input value={fiInflation} onChange={(e) => setFiInflation(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                    </label>
                  )}
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Tributação</span>
                    <select value={fiTaxRegime} onChange={(e) => setFiTaxRegime(e.target.value as typeof fiTaxRegime)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                      <option value="BrazilRegressiveIr">IR Regressivo (Lei 11.033/04)</option>
                      <option value="Exempt">Isento (LCI/LCA/CRI/CRA)</option>
                    </select>
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Taxa custódia/adm (% a.a.)</span>
                    <input value={fiFee} onChange={(e) => setFiFee(e.target.value)} type="number" step="0.05" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                </div>
                <button type="button" onClick={() => fiMutation.mutate()} className="rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
                  {t.calculators.calculate}
                </button>
                {fiMutation.error && <ErrorCard message={(fiMutation.error as Error).message} />}
                {fiMutation.data && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                      <p className="text-xs text-muted-foreground">Saldo Bruto</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{fiMutation.data.grossFinalBalance} BRL</p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                      <p className="text-xs text-muted-foreground">IR Estimado ({fiMutation.data.appliedTaxRatePercent}%)</p>
                      <p className="mt-1 text-lg font-bold tabular-nums text-amber-500">{fiMutation.data.estimatedTax} BRL</p>
                    </div>
                    <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                      <p className="text-xs text-muted-foreground">Saldo Líquido</p>
                      <p className="mt-1 text-lg font-bold tabular-nums text-emerald-500">{fiMutation.data.netFinalBalance} BRL</p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                      <p className="text-xs text-muted-foreground">Retorno Líquido</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{fiMutation.data.netReturnPercent}%</p>
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === "compare" && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Valor inicial (BRL)</span>
                    <input value={cmpPrincipal} onChange={(e) => setCmpPrincipal(e.target.value)} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Prazo (meses)</span>
                    <input value={cmpMonths} onChange={(e) => setCmpMonths(Number(e.target.value))} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">CDI base (% a.a.)</span>
                    <input value={cmpCdiRate} onChange={(e) => setCmpCdiRate(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                </div>
                <button type="button" onClick={() => cmpMutation.mutate()} className="rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
                  {t.calculators.calculate}
                </button>
                {cmpMutation.error && <ErrorCard message={(cmpMutation.error as Error).message} />}
                {cmpMutation.data && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border/60 text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-4">Cenário</th>
                          <th className="py-2 pr-4">Bruto</th>
                          <th className="py-2 pr-4">IR</th>
                          <th className="py-2 pr-4">Taxas</th>
                          <th className="py-2 pr-4">Líquido</th>
                          <th className="py-2">Retorno Líq.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {cmpMutation.data.scenarios.map((s) => (
                          <tr key={s.label} className={s.label === cmpMutation.data.bestNetScenarioLabel ? "bg-emerald-500/10" : ""}>
                            <td className="py-2.5 pr-4 font-semibold">{s.label}</td>
                            <td className="py-2.5 pr-4 font-mono">{s.grossFinalBalance}</td>
                            <td className="py-2.5 pr-4 font-mono">{s.estimatedTax}</td>
                            <td className="py-2.5 pr-4 font-mono">{s.estimatedFees}</td>
                            <td className="py-2.5 pr-4 font-mono font-bold text-emerald-500">{s.netFinalBalance}</td>
                            <td className="py-2.5 font-mono">{s.netReturnPercent}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {tab === "inflation" && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Valor original (BRL)</span>
                    <input value={infAmount} onChange={(e) => setInfAmount(e.target.value)} type="number" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Data inicial</span>
                    <input value={infStart} onChange={(e) => setInfStart(e.target.value)} type="date" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Data final</span>
                    <input value={infEnd} onChange={(e) => setInfEnd(e.target.value)} type="date" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                </div>
                <button type="button" onClick={() => infMutation.mutate()} className="rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
                  {t.calculators.calculate}
                </button>
                {infMutation.error && <ErrorCard message={(infMutation.error as Error).message} />}
                {infMutation.data && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                        <p className="text-xs text-muted-foreground">Valor Corrigido (IPCA)</p>
                        <p className="mt-1 text-xl font-bold tabular-nums">{infMutation.data.correctedAmount} BRL</p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">Inflação Acumulada ({infMutation.data.monthsCount} meses)</p>
                        <p className="mt-1 text-xl font-bold tabular-nums">{infMutation.data.accumulatedInflationPercent}%</p>
                      </div>
                      <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                        <p className="text-xs text-muted-foreground">Poder de Compra Remanescente</p>
                        <p className="mt-1 text-xl font-bold tabular-nums">{infMutation.data.purchasingPowerRemainingPercent}%</p>
                      </div>
                    </div>
                    <FinancialSeriesChart
                      title={
                        language === "pt-BR"
                          ? `Correção Monetária via IPCA Oficial (${infMutation.data.sourceProvider})`
                          : `Monetary Correction via Official IPCA (${infMutation.data.sourceProvider})`
                      }
                      points={infMutation.data.series.map((p) => ({
                        time: p.referenceDate,
                        value: Number(p.correctedAmount),
                      }))}
                      disableSma
                    />
                  </div>
                )}
              </>
            )}

            {tab === "realReturn" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Rentabilidade Nominal (%)</span>
                    <input value={rrNominal} onChange={(e) => setRrNominal(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Inflação do Período (%)</span>
                    <input value={rrInflation} onChange={(e) => setRrInflation(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                </div>
                <button type="button" onClick={() => rrMutation.mutate()} className="rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
                  {t.calculators.calculate}
                </button>
                {rrMutation.error && <ErrorCard message={(rrMutation.error as Error).message} />}
                {rrMutation.data && (
                  <div className="rounded-xl border border-primary/40 bg-primary/10 p-5">
                    <p className="text-xs text-muted-foreground">Rentabilidade Real (Relação de Fisher)</p>
                    <p className="mt-1 text-3xl font-bold tabular-nums text-emerald-500">
                      {rrMutation.data.realReturnPercent}%
                    </p>
                    <p className="mt-2 font-mono text-xs text-muted-foreground">{rrMutation.data.formula}</p>
                  </div>
                )}
              </>
            )}

            {tab === "intlPurchase" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Valor estrangeiro</span>
                    <input value={ipAmount} onChange={(e) => setIpAmount(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Moeda</span>
                    <select value={ipCurrency} onChange={(e) => setIpCurrency(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                      {["USD", "EUR", "GBP", "CAD", "CHF"].map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Spread (%)</span>
                    <input value={ipSpread} onChange={(e) => setIpSpread(e.target.value)} type="number" step="0.1" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Tarifa fixa (BRL)</span>
                    <input value={ipFee} onChange={(e) => setIpFee(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs space-y-1">
                    <span className="text-muted-foreground">Tributo / IOF (%)</span>
                    <input value={ipTax} onChange={(e) => setIpTax(e.target.value)} type="number" step="0.01" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                  </label>
                </div>
                <button type="button" onClick={() => ipMutation.mutate()} className="rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
                  {t.calculators.calculate}
                </button>
                {ipMutation.error && <ErrorCard message={(ipMutation.error as Error).message} />}
                {ipMutation.data && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                      <p className="text-xs text-muted-foreground">Conversão Base (taxa {ipMutation.data.baseExchangeRate})</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{ipMutation.data.baseConvertedAmount} BRL</p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                      <p className="text-xs text-muted-foreground">Custo de Spread</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{ipMutation.data.spreadCost} BRL</p>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                      <p className="text-xs text-muted-foreground">Tributo ({ipMutation.data.taxPercent}%)</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{ipMutation.data.taxCost} BRL</p>
                    </div>
                    <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
                      <p className="text-xs text-muted-foreground">Custo Total (CET {ipMutation.data.allInEffectiveRate})</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">{ipMutation.data.totalCost} BRL</p>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
