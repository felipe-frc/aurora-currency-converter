import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import * as platformApiModule from "@/services/platformApi";
import CalculatorsPage from "@/pages/CalculatorsPage";
import CalendarPage from "@/pages/CalendarPage";
import CommoditiesPage from "@/pages/CommoditiesPage";
import EconomicsPage from "@/pages/EconomicsPage";
import FavoritesPage from "@/pages/FavoritesPage";
import FxStudioPage from "@/pages/FxStudioPage";
import MarketsPage from "@/pages/MarketsPage";
import OverviewPage from "@/pages/OverviewPage";
import SourcesPage from "@/pages/SourcesPage";

function wrap(ui: React.ReactNode, path = "/") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { hook } = memoryLocation({ path });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider defaultTheme="dark">
        <LanguageProvider defaultLanguage="pt-BR">
          <Router hook={hook}>{ui}</Router>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe("Portal interactive backend-connected flows", () => {
  beforeEach(() => {
    vi.spyOn(platformApiModule, "isPlatformBackendConfigured").mockReturnValue(true);
    vi.spyOn(platformApiModule.platformApi, "getLatestRates").mockResolvedValue({
      base: "USD",
      quoteTimestamp: "2026-10-01T12:00:00Z",
      ingestedAtUtc: "2026-10-01T12:05:00Z",
      provider: "ECB/Frankfurter",
      updateFrequency: "daily",
      isStale: false,
      rates: { BRL: "5.5626", EUR: "0.9167" },
    });
    vi.spyOn(platformApiModule.platformApi, "getHistoricalRates").mockResolvedValue({
      base: "USD",
      quote: "BRL",
      provider: "BCB/PTAX",
      granularity: "daily",
      page: 1,
      pageSize: 100,
      totalItems: 2,
      points: [
        { referenceDate: "2026-09-30", rate: "5.5100" },
        { referenceDate: "2026-10-01", rate: "5.5626" },
      ],
    });
    vi.spyOn(platformApiModule.platformApi, "convertBatch").mockResolvedValue({
      items: [
        {
          from: "USD",
          to: "BRL",
          amount: "1000.00",
          convertedAmount: "5562.60",
          rate: "5.562600",
          minorUnits: 2,
          roundingPolicy: "BankersEven",
          quoteTimestamp: "2026-10-01T12:00:00Z",
          provider: "BCB/PTAX",
          isStale: false,
          resolutionMode: "Direct",
        },
      ],
    });
    vi.spyOn(platformApiModule.platformApi, "getEconomicIndicators").mockResolvedValue([
      {
        code: "BR_SELIC_TARGET",
        sourceSeriesCode: "432",
        country: "BR",
        names: { "pt-BR": "Taxa Selic Meta", "en-US": "Selic Target Rate" },
        unit: "% a.a.",
        frequency: "daily",
        value: "13.25",
        referenceDate: "2026-10-01",
        ingestedAtUtc: "2026-10-01T12:00:00Z",
        provider: "BCB/SGS",
        attribution: "Banco Central do Brasil",
      },
    ]);
    vi.spyOn(platformApiModule.platformApi, "getEconomicHistory").mockResolvedValue({
      indicatorCode: "BR_SELIC_TARGET",
      names: { "pt-BR": "Taxa Selic Meta", "en-US": "Selic Target Rate" },
      unit: "% a.a.",
      frequency: "daily",
      provider: "BCB/SGS",
      attribution: "Banco Central do Brasil",
      page: 1,
      pageSize: 150,
      totalItems: 2,
      points: [
        { referenceDate: "2026-09-01", value: "13.00" },
        { referenceDate: "2026-10-01", value: "13.25" },
      ],
    });
    vi.spyOn(platformApiModule.platformApi, "getCommodities").mockResolvedValue([
      {
        code: "ICBR_TOTAL",
        canonicalId: "CMDTY:BR:ICBR_TOTAL",
        names: { "pt-BR": "IC-Br Total", "en-US": "IC-Br Total" },
        category: "Composite",
        unit: "Index",
        currency: "BRL",
        priceType: "ReferenceIndex",
        frequency: "monthly",
        value: "460.62",
        referenceDate: "2026-10-01",
        ingestedAtUtc: "2026-10-01T12:00:00Z",
        provider: "BCB/SGS IC-Br",
        attribution: "BCB IC-Br",
      },
    ]);
    vi.spyOn(platformApiModule.platformApi, "getCommodityHistory").mockResolvedValue({
      code: "ICBR_TOTAL",
      canonicalId: "CMDTY:BR:ICBR_TOTAL",
      names: { "pt-BR": "IC-Br Total", "en-US": "IC-Br Total" },
      category: "Composite",
      unit: "Index",
      currency: "BRL",
      priceType: "ReferenceIndex",
      frequency: "monthly",
      provider: "BCB/SGS IC-Br",
      attribution: "BCB IC-Br",
      page: 1,
      pageSize: 150,
      totalItems: 2,
      hasInternalGaps: false,
      points: [
        { referenceDate: "2026-09-01", value: "462.94" },
        { referenceDate: "2026-10-01", value: "460.62" },
      ],
    });
    vi.spyOn(platformApiModule.platformApi, "getCalendarEvents").mockResolvedValue({
      from: "2026-10-01",
      to: "2026-11-30",
      page: 1,
      pageSize: 50,
      totalItems: 1,
      items: [
        {
          id: "ibge:101",
          title: "IPCA Mensal",
          country: "BR",
          category: "Inflation",
          scheduledAtUtc: "2026-10-10T12:00:00Z",
          timeZoneId: "America/Sao_Paulo",
          sourceName: "IBGE",
          sourceUrl: "https://www.ibge.gov.br",
          ingestedAtUtc: "2026-10-01T12:00:00Z",
        },
      ],
    });
    vi.spyOn(platformApiModule.platformApi, "getProviders").mockResolvedValue([
      {
        slug: "bcb-sgs",
        displayName: "BCB/SGS",
        category: "economics",
        operationalState: "Active",
        requiresApiKey: false,
        allowsPublicDisplay: true,
        allowsRedistribution: true,
        licenseSummary: "ODbL 1.0",
        attributionText: "BCB",
        documentationUrl: "https://dadosabertos.bcb.gov.br",
        rateLimitSummary: "Cache 6h",
      },
    ]);
    vi.spyOn(platformApiModule.platformApi, "searchBrCompanies").mockResolvedValue([
      {
        cvmCode: "9512",
        cnpj: "33.000.167/0001-01",
        legalName: "PETROLEO BRASILEIRO S.A. PETROBRAS",
        sector: "Petróleo, Gás e Biocombustíveis",
        status: "ATIVO",
        registrationCategory: "Categoria A",
        sourceUrl: "https://www.rad.cvm.gov.br",
        attribution: "CVM",
      },
    ]);
    vi.spyOn(platformApiModule.platformApi, "getUsFundamentals").mockResolvedValue({
      symbol: "AAPL",
      cik: "0000320193",
      entityName: "Apple Inc.",
      fetchedAtUtc: "2026-10-01T12:00:00Z",
      provider: "SEC EDGAR",
      attribution: "SEC EDGAR",
      sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=0000320193",
      metrics: [
        {
          tag: "Revenues",
          labelPtBr: "Receita Total",
          labelEnUs: "Total Revenue",
          unit: "USD",
          value: 391000000000,
          endDate: "2025-09-27",
          fiscalPeriod: "FY",
          form: "10-K",
        },
      ],
    });
    vi.spyOn(platformApiModule.platformApi, "getMarketCategory").mockResolvedValue({
      category: "br-equities",
      isAvailable: false,
      unavailabilityReason: "Licença comercial necessária",
      provider: {
        slug: "brapi",
        displayName: "brapi.dev",
        category: "br-equities",
        operationalState: "LicenseRestricted",
        requiresApiKey: true,
        allowsPublicDisplay: false,
        allowsRedistribution: false,
        licenseSummary: "Plano gratuito restrito",
        attributionText: "brapi.dev",
        documentationUrl: "https://brapi.dev/docs",
        rateLimitSummary: "1 req/s",
        unavailabilityReason: "Licença comercial necessária",
      },
      items: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("loads Overview, Economics, Commodities, Calendar, FxStudio, Markets, and Favorites with real contracts", async () => {
    const user = userEvent.setup();

    const r1 = wrap(<OverviewPage />);
    expect(await screen.findByText("USD/BRL")).toBeInTheDocument();
    expect(await screen.findByText("Taxa Selic Meta")).toBeInTheDocument();
    expect(await screen.findByText("IC-Br Total")).toBeInTheDocument();
    expect(await screen.findByText("IPCA Mensal")).toBeInTheDocument();
    r1.unmount();

    const r2 = wrap(<EconomicsPage />);
    expect((await screen.findAllByText("Taxa Selic Meta")).length).toBeGreaterThan(0);
    r2.unmount();

    const r3 = wrap(<CommoditiesPage />);
    expect((await screen.findAllByText("IC-Br Total")).length).toBeGreaterThan(0);
    r3.unmount();

    const r4 = wrap(<CalendarPage />);
    expect((await screen.findAllByText("IPCA Mensal")).length).toBeGreaterThan(0);
    r4.unmount();

    const r5 = wrap(<FxStudioPage />);
    const batchBtn = screen.getByRole("button", { name: /Converter para Cesta/i });
    await user.click(batchBtn);
    expect(await screen.findByText("5562.60 BRL")).toBeInTheDocument();
    r5.unmount();

    const r6 = wrap(<MarketsPage />, "/markets/br-equities");
    expect(await screen.findByText(/Licença comercial necessária/i)).toBeInTheDocument();
    expect(await screen.findByText(/PETROLEO BRASILEIRO/i)).toBeInTheDocument();
    r6.unmount();

    const r6b = wrap(<MarketsPage />, "/markets/global-equities");
    expect(await screen.findByText(/Apple Inc\./i)).toBeInTheDocument();
    r6b.unmount();

    const r7 = wrap(<FavoritesPage />);
    expect(screen.getByText(/Meus Favoritos Locais/i)).toBeInTheDocument();
    r7.unmount();

    const r8 = wrap(<SourcesPage />, "/sources");
    expect(await screen.findByText("BCB/SGS")).toBeInTheDocument();
    r8.unmount();
  }, 20_000);

  it("executes all 6 financial calculators via backend contracts", async () => {
    const user = userEvent.setup();

    vi.spyOn(platformApiModule.platformApi, "calculateCompoundInterest").mockResolvedValue({
      currency: "BRL",
      initialPrincipal: "10000.00",
      monthlyContribution: "500.00",
      effectiveAnnualRatePercent: "12",
      effectiveMonthlyRatePercent: "0.948879",
      months: 24,
      totalContributed: "22000.00",
      totalInterest: "3800.00",
      finalBalance: "25800.00",
      evolution: [
        { month: 0, totalContributed: "10000.00", accumulatedInterest: "0.00", balance: "10000.00" },
        { month: 1, totalContributed: "10500.00", accumulatedInterest: "94.89", balance: "10594.89" },
      ],
      methodologyNote: "Simulated",
    });

    vi.spyOn(platformApiModule.platformApi, "simulateFixedIncome").mockResolvedValue({
      label: "PostFixedCdi",
      productType: "PostFixedCdi",
      currency: "BRL",
      months: 24,
      approximateDays: 720,
      effectiveGrossAnnualRatePercent: "13.25",
      appliedTaxRatePercent: "17.5",
      totalContributed: "10000.00",
      grossFinalBalance: "12825.56",
      grossInterest: "2825.56",
      estimatedTax: "494.47",
      estimatedFees: "0.00",
      netFinalBalance: "12331.09",
      netInterest: "2331.09",
      grossReturnPercent: "28.2556",
      netReturnPercent: "23.3109",
      evolution: [],
      methodologyNote: "Simulated",
    });

    vi.spyOn(platformApiModule.platformApi, "compareInvestments").mockResolvedValue({
      scenarios: [
        {
          label: "LCI/LCA 90% CDI (Isento IR)",
          productType: "PostFixedCdi",
          currency: "BRL",
          months: 24,
          approximateDays: 720,
          effectiveGrossAnnualRatePercent: "11.925",
          appliedTaxRatePercent: "0",
          totalContributed: "20000.00",
          grossFinalBalance: "25054.10",
          grossInterest: "5054.10",
          estimatedTax: "0.00",
          estimatedFees: "0.00",
          netFinalBalance: "25054.10",
          netInterest: "5054.10",
          grossReturnPercent: "25.27",
          netReturnPercent: "25.27",
          evolution: [],
          methodologyNote: "Simulated",
        },
      ],
      bestNetScenarioLabel: "LCI/LCA 90% CDI (Isento IR)",
      methodologyNote: "Simulated",
    });

    vi.spyOn(platformApiModule.platformApi, "calculateInflation").mockResolvedValue({
      currency: "BRL",
      originalAmount: "1000.00",
      correctedAmount: "1120.45",
      accumulatedInflationPercent: "12.045",
      purchasingPowerRemainingPercent: "89.25",
      startDate: "2023-01-01",
      endDate: "2025-12-01",
      monthsCount: 35,
      sourceProvider: "BCB/SGS",
      series: [{ referenceDate: "2023-01-01", monthlyRatePercent: "0.53", accumulatedFactor: "1.0053", correctedAmount: "1005.30" }],
      methodologyNote: "IPCA",
    });

    vi.spyOn(platformApiModule.platformApi, "calculateRealReturn").mockResolvedValue({
      nominalReturnPercent: "13.5",
      inflationPercent: "4.5",
      realReturnPercent: "8.6124",
      formula: "r_real = ((1 + r_nominal) / (1 + inflation)) - 1",
      methodologyNote: "Fisher",
    });

    vi.spyOn(platformApiModule.platformApi, "calculateInternationalPurchase").mockResolvedValue({
      foreignCurrency: "USD",
      targetCurrency: "BRL",
      foreignAmount: "250.00",
      baseExchangeRate: "5.562600",
      spreadPercent: "4",
      effectiveRateWithSpread: "5.785104",
      baseConvertedAmount: "1390.65",
      spreadCost: "55.63",
      feeCost: "0.00",
      taxPercent: "3.38",
      taxCost: "48.88",
      totalCost: "1495.16",
      allInEffectiveRate: "5.980640",
      methodologyNote: "Estimated",
    });

    wrap(<CalculatorsPage />);

    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect(await screen.findByText("25800.00 BRL")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Renda Fixa/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect(await screen.findByText("12331.09 BRL")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Comparar Cenários/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect((await screen.findAllByText("25054.10")).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("tab", { name: /Inflação/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect(await screen.findByText("1120.45 BRL")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Rentabilidade Real/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect(await screen.findByText("8.6124%")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Compras Internacionais/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    await waitFor(() => {
      expect(screen.getByText("1495.16 BRL")).toBeInTheDocument();
    });
  });
});
