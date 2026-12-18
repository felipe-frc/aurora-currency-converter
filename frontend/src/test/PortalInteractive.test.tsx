import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentProvider } from "@/contexts/ConsentContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import * as platformApiModule from "@/services/platformApi";
import CalculatorsPage from "@/pages/CalculatorsPage";
import CalendarPage from "@/pages/CalendarPage";
import CommoditiesPage from "@/pages/CommoditiesPage";
import EconomicsPage from "@/pages/EconomicsPage";
import FavoritesPage from "@/pages/FavoritesPage";
import FxStudioPage from "@/pages/FxStudioPage";
import * as exchange from "@/services/exchangeService";
import MarketsPage from "@/pages/MarketsPage";
import OverviewPage from "@/pages/OverviewPage";
import SourcesPage from "@/pages/SourcesPage";
import { geography, snapshot } from "@/test/observatoryFixtures";
vi.mock("@/components/observatory/GlobeStage", async () => {
  const { useEffect } = await import("react");
  return { GlobeStage: ({ onReady }: { onReady?: () => void }) => {
    useEffect(() => { onReady?.(); }, [onReady]);
    return <div>Interactive globe</div>;
  } };
});

function wrap(ui: React.ReactNode, path = "/", lang: "pt-BR" | "en-US" = "pt-BR") {
  window.localStorage.clear();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { hook } = memoryLocation({ path });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider defaultTheme="dark">
        <LanguageProvider defaultLanguage={lang}>
          <ConsentProvider>
            <Router hook={hook}>{ui}</Router>
          </ConsentProvider>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe("Portal interactive backend-connected flows", () => {
  beforeEach(() => {
    vi.spyOn(platformApiModule, "isPlatformBackendConfigured").mockReturnValue(true);
    vi.spyOn(exchange, "isPlatformApiConfigured").mockReturnValue(true);
    vi.spyOn(exchange, "requestPlatformConversion").mockResolvedValue({ convertedAmount: 20, rate: .2, quoteTimestamp: "2026-10-01T12:00:00Z", provider: "ECB/Frankfurter", isStale: false });
    vi.spyOn(platformApiModule.platformApi, "getObservatoryGeography").mockResolvedValue(geography);
    vi.spyOn(platformApiModule.platformApi, "getObservatorySnapshot").mockResolvedValue(snapshot);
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
        unit: "pts (Base Dez/2005=100, cesta em BRL)",
        currency: "INDEX",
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
      unit: "pts (Base Dez/2005=100, cesta em BRL)",
      currency: "INDEX",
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
        tradingMarkets: "BOLSA, BALCÃO ORGANIZADO",
      },
    ]);
    vi.spyOn(platformApiModule.platformApi, "getBrFundamentals").mockResolvedValue({
      cvmCode: "9512",
      cnpj: "33.000.167/0001-01",
      legalName: "PETROLEO BRASILEIRO S.A. PETROBRAS",
      sector: "Petróleo e Gás",
      tradingMarkets: "BOLSA, BALCÃO ORGANIZADO",
      registrationCategory: "Categoria A",
      fetchedAtUtc: "2026-10-01T12:00:00Z",
      provider: "CVM Dados Abertos",
      attribution: "CVM",
      sourceUrl: "https://www.rad.cvm.gov.br",
      methodologyNote: "DFP/ITR CVM",
      periods: [
        {
          referenceDate: "2025-12-31",
          documentType: "DFP",
          statementScope: "Consolidado",
          version: 1,
          currency: "BRL",
          originalScale: "MIL",
          revenue: 497549000000,
          operatingIncome: 145628000000,
          netIncome: 85000000000,
          totalAssets: 1223389000000,
          totalLiabilities: 750000000000,
          shareholdersEquity: 473389000000,
          netMarginPercent: 17.08,
          roePercent: 17.96,
          debtToAssetsPercent: 61.31,
        },
      ],
    });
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

  it("keeps global search results reachable by keyboard, closes on Escape and follows the real destination", async () => {
    const user = userEvent.setup();
    vi.spyOn(platformApiModule.platformApi, "searchAssets").mockResolvedValue([{
      canonicalId: "ECON:BR:BR_SELIC_TARGET", assetClass: "EconomicIndicator", market: "BR",
      symbol: "SELIC", names: { "pt-BR": "Taxa Selic Meta" }, provider: "BCB/SGS", isAvailable: true,
    }]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const location = memoryLocation({ path: "/", record: true });
    render(<QueryClientProvider client={client}><ThemeProvider><LanguageProvider><Router hook={location.hook}><PortalLayout>Conteúdo</PortalLayout></Router></LanguageProvider></ThemeProvider></QueryClientProvider>);
    const trigger = screen.getByRole("button", { name: "Busca global" });
    await user.click(trigger);
    const search = screen.getByRole("searchbox");
    await user.type(search, "Selic");
    const result = await screen.findByRole("button", { name: /SELIC · Taxa Selic Meta/ });
    await user.tab();
    expect(result).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("region", { name: "Resultados da pesquisa" })).not.toBeInTheDocument();
    await user.click(trigger);
    await user.type(screen.getByRole("searchbox"), "Selic");
    await screen.findByRole("button", { name: /SELIC · Taxa Selic Meta/ });
    await user.tab();
    await user.keyboard("{Enter}");
    expect(location.history).toEqual(["/", "/economics"]);
  });

  it("loads Overview, Economics, Commodities, Calendar, FxStudio, Markets, and Favorites with real contracts", async () => {
    const user = userEvent.setup();

    const r1 = wrap(<OverviewPage />);
    expect(await screen.findByText("Observatório financeiro global")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Indicador econômico")).toBeEnabled());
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
    expect(await screen.findByText(/R\$\s*5\.562,60/)).toBeInTheDocument();
    r5.unmount();

    const r6 = wrap(<MarketsPage />, "/markets/br-equities");
    expect((await screen.findAllByText(/PETROLEO BRASILEIRO/i)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/R\$\s*497,55 bi/)).toBeInTheDocument();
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
      calendarDays: 730,
      startDate: "2025-01-01",
      redemptionDate: "2027-01-01",
      estimatedIof: "0.00",
      lots: [],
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
          calendarDays: 730,
      startDate: "2025-01-01",
      redemptionDate: "2027-01-01",
      estimatedIof: "0.00",
      lots: [],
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
    expect((await screen.findAllByText(/R\$\s*25\.800,00/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Meses decorridos/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("tab", { name: /Renda Fixa/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect(await screen.findByText(/R\$\s*12\.331,09/)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Comparar Cenários/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect((await screen.findAllByText(/R\$\s*25\.054,10/)).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("tab", { name: /Inflação/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect(await screen.findByText(/R\$\s*1\.120,45/)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Rentabilidade Real/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    expect(await screen.findByText("8,61%")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Compras Internacionais/i }));
    await user.click(screen.getByRole("button", { name: "Calcular" }));
    await waitFor(() => {
      expect(screen.getByText(/R\$\s*1\.495,16/)).toBeInTheDocument();
    });
  });

  it("exercises Markets (crypto search/sort/history/favorites, indices regional tabs, global ticker switch, BR search) and Sources health states", async () => {
    const user = userEvent.setup();

    vi.spyOn(platformApiModule.platformApi, "getMarketCategory").mockImplementation(async (cat) => {
      if (cat === "crypto") {
        return {
          category: "crypto",
          isAvailable: true,
          unavailabilityReason: null,
          provider: {
            slug: "coinmetrics",
            displayName: "Coin Metrics Community API",
            category: "crypto",
            operationalState: "Active",
            configurationState: "Enabled",
            healthStatus: "Operational",
            requiresApiKey: false,
            allowsPublicDisplay: true,
            allowsRedistribution: true,
            licenseSummary: "CC BY-NC 4.0 (Coin Metrics Community Data)",
            attributionText: "Data provided by Coin Metrics Community API (CC BY-NC 4.0 — https://docs.coinmetrics.io/)",
            documentationUrl: "https://docs.coinmetrics.io/",
            rateLimitSummary: "10 req/6s per IP",
          },
          items: [
            {
              canonicalId: "CRYPTO:GLOBAL:BTC",
              assetClass: "Cryptocurrency",
              market: "GLOBAL",
              symbol: "BTC",
              name: "Bitcoin",
              category: "crypto",
              tradingCurrency: "USD",
              price: "58913.25",
              change: "-683.39",
              changePercent: "-1.15",
              volume: "7099921280",
              marketCap: "1185353925551",
              quoteTimestamp: "2026-12-02T00:00:00Z",
              ingestedAtUtc: "2026-12-03T10:00:00Z",
              granularity: "daily",
              validityState: "valid",
              provider: "Coin Metrics",
              attribution: "Data provided by Coin Metrics Community API (CC BY-NC 4.0 — https://docs.coinmetrics.io/)",
            },
            {
              canonicalId: "CRYPTO:GLOBAL:SOL",
              assetClass: "Cryptocurrency",
              market: "GLOBAL",
              symbol: "SOL",
              name: "Solana",
              category: "crypto",
              tradingCurrency: "USD",
              price: "70.58",
              change: "-1.92",
              changePercent: "-2.65",
              volume: "792445061",
              marketCap: null,
              quoteTimestamp: "2026-12-02T00:00:00Z",
              ingestedAtUtc: "2026-12-03T10:00:00Z",
              granularity: "daily",
              validityState: "valid",
              provider: "Coin Metrics",
              attribution: "Data provided by Coin Metrics Community API (CC BY-NC 4.0 — https://docs.coinmetrics.io/)",
            },
          ],
        };
      }
      return {
        category: cat,
        isAvailable: false,
        unavailabilityReason: "Licença necessária",
        provider: null,
        items: [],
      };
    });

    vi.spyOn(platformApiModule.platformApi, "getMarketAssetDetail").mockResolvedValue({
      canonicalId: "CRYPTO:GLOBAL:BTC",
      isAvailable: true,
      unavailabilityReason: null,
      provider: null,
      quote: null,
      history: [
        { timestamp: "2026-11-30T00:00:00Z", open: "58000", high: "58000", low: "58000", close: "58000", provider: "Coin Metrics" },
        { timestamp: "2026-12-02T00:00:00Z", open: "58913.25", high: "58913.25", low: "58913.25", close: "58913.25", provider: "Coin Metrics" },
      ],
    });

    // Crypto view: sort, timeframe 30D/90D/365D, filter, favorite toggle, Coin Metrics attribution
    const rCrypto = wrap(<MarketsPage />, "/markets/crypto");
    expect(await screen.findByText("Bitcoin")).toBeInTheDocument();
    expect(screen.getByText("Solana")).toBeInTheDocument();
    expect(screen.getByText("CC BY-NC 4.0")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Preço Ref\./i }));
    await user.click(screen.getByRole("button", { name: /Var\. Diária %/i }));
    await user.click(screen.getByRole("button", { name: /Volume Spot/i }));
    await user.click(screen.getByRole("button", { name: /Capitalização/i }));
    await user.click(screen.getByRole("button", { name: "90D" }));
    await user.click(screen.getByRole("button", { name: "365D" }));
    await user.click(screen.getByRole("button", { name: /Favoritar BTC/i }));
    const cryptoSearch = screen.getByRole("searchbox");
    await user.type(cryptoSearch, "Sol");
    expect(screen.getByText("Solana")).toBeInTheDocument();
    rCrypto.unmount();

    // Indices view: verify honest TradingView CFD/index disclosure banner
    const rIdx = wrap(<MarketsPage />, "/markets/indices");
    expect(screen.getByText(/FOREXCOM/i)).toBeInTheDocument();
    rIdx.unmount();

    // Global equities: switch ticker & EN-US rendering
    const rGlobal = wrap(<MarketsPage />, "/markets/global-equities", "en-US");
    expect(await screen.findByText(/Apple Inc\./i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "MSFT" }));
    rGlobal.unmount();

    // BR equities: search input & select company
    const rBr = wrap(<MarketsPage />, "/markets/br-equities", "en-US");
    const petroMatches = await screen.findAllByText(/PETROLEO BRASILEIRO/i);
    expect(petroMatches.length).toBeGreaterThan(0);
    await user.click(petroMatches[0]);
    rBr.unmount();

    // Sources page: all health & config states
    vi.spyOn(platformApiModule.platformApi, "getProviders").mockResolvedValue([
      {
        slug: "eia",
        displayName: "EIA Open Data v2",
        category: "commodities",
        operationalState: "Active",
        configurationState: "Enabled",
        healthStatus: "Operational",
        lastSuccessAtUtc: "2026-12-02T20:00:00Z",
        lastValidObservationDate: "2026-12-01",
        requiresApiKey: true,
        allowsPublicDisplay: true,
        allowsRedistribution: true,
        licenseSummary: "Public Domain",
        attributionText: "EIA",
        documentationUrl: "https://www.eia.gov/opendata/",
        rateLimitSummary: "API key",
      },
      {
        slug: "eurostat",
        displayName: "Eurostat",
        category: "economics",
        operationalState: "Active",
        configurationState: "Enabled",
        healthStatus: "PartiallyOperational",
        requiresApiKey: false,
        allowsPublicDisplay: true,
        allowsRedistribution: true,
        licenseSummary: "CC BY 4.0",
        attributionText: "Eurostat",
        documentationUrl: "https://ec.europa.eu/eurostat",
        rateLimitSummary: "Open",
      },
      {
        slug: "stale-prov",
        displayName: "Stale Provider",
        category: "economics",
        operationalState: "Active",
        configurationState: "Enabled",
        healthStatus: "StaleData",
        requiresApiKey: false,
        allowsPublicDisplay: true,
        allowsRedistribution: true,
        licenseSummary: "Open",
        attributionText: "Stale",
        documentationUrl: "https://example.com",
        rateLimitSummary: "Open",
      },
      {
        slug: "down-prov",
        displayName: "Down Provider",
        category: "economics",
        operationalState: "CredentialRequired",
        configurationState: "CredentialRequired",
        healthStatus: "TemporarilyUnavailable",
        unavailabilityReason: "Key missing",
        knownLimitation: "Needs free key",
        requiresApiKey: true,
        allowsPublicDisplay: false,
        allowsRedistribution: false,
        licenseSummary: "Restricted",
        attributionText: "Down",
        documentationUrl: "https://example.com",
        rateLimitSummary: "Limited",
      },
      {
        slug: "brapi",
        displayName: "brapi.dev",
        category: "br-equities",
        operationalState: "LicenseRestricted",
        configurationState: "LicenseRestricted",
        healthStatus: "NotYetValidated",
        unavailabilityReason: "Commercial license required",
        requiresApiKey: true,
        allowsPublicDisplay: false,
        allowsRedistribution: false,
        licenseSummary: "Commercial",
        attributionText: "brapi",
        documentationUrl: "https://brapi.dev",
        rateLimitSummary: "Limited",
      },
    ]);
    const rSources = wrap(<SourcesPage />, "/sources", "pt-BR");
    expect((await screen.findAllByText("EIA Open Data v2")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Eurostat").length).toBeGreaterThan(0);
    expect(screen.getAllByText("brapi.dev").length).toBeGreaterThan(0);
    rSources.unmount();

    // Economics, Commodities, Calendar, FxStudio filters & controls in EN-US
    const rEcon = wrap(<EconomicsPage />, "/economics", "en-US");
    expect((await screen.findAllByText("Selic Target Rate")).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "BR" }));
    await user.click(screen.getByRole("button", { name: /Favorite Selic Target Rate/i }));
    rEcon.unmount();

    const rCmd = wrap(<CommoditiesPage />, "/commodities", "en-US");
    expect((await screen.findAllByText("IC-Br Total")).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: /Composite/i }));
    await user.click(screen.getByRole("button", { name: /Favorite IC-Br Total/i }));
    rCmd.unmount();

    const rCal = wrap(<CalendarPage />, "/calendar", "en-US");
    expect((await screen.findAllByText("IPCA Mensal")).length).toBeGreaterThan(0);
    await user.selectOptions(screen.getByLabelText(/Country/i), "BR");
    await user.selectOptions(screen.getByLabelText(/Time zone/i), "UTC");
    rCal.unmount();

    const rFx = wrap(<FxStudioPage />, "/fx", "en-US");
    await user.click(screen.getByRole("button", { name: "30D" }));
    await user.click(screen.getByRole("button", { name: "90D" }));
    await user.click(screen.getByRole("button", { name: "365D" }));
    rFx.unmount();
  }, 25_000);

  it("refetches stale queries automatically when browser connectivity recovers", async () => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 0,
          retry: false,
          refetchOnWindowFocus: false,
          refetchOnReconnect: true,
        },
      },
    });

    const spy = vi.spyOn(platformApiModule.platformApi, "getEconomicIndicators");
    const r = render(
      <QueryClientProvider client={qc}>
        <ThemeProvider defaultTheme="dark">
          <LanguageProvider defaultLanguage="pt-BR">
            <Router hook={memoryLocation({ path: "/economics" }).hook}>
              <EconomicsPage />
            </Router>
          </LanguageProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    expect((await screen.findAllByText("Taxa Selic Meta")).length).toBeGreaterThan(0);
    const initialCalls = spy.mock.calls.length;

    // Simulate connectivity loss followed by browser online event
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));

    await waitFor(() => {
      expect(spy.mock.calls.length).toBeGreaterThan(initialCalls);
    });
    r.unmount();
    qc.clear();
  });
});
