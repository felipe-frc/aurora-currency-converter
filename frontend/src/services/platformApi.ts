import type {
  ObservatoryGeography, ObservatorySnapshot, ObservatoryPanel,
  BatchConvertResponse,
  CommodityHistoryResponse,
  CommoditySummary,
  CompareInvestmentsResponse,
  CompoundInterestResponse,
  CvmCompanyFundamentals,
  CvmCompanySummary,
  EconomicCalendarResponse,
  EconomicHistoryResponse,
  EconomicIndicatorSummary,
  FixedIncomeResponse,
  HistoricalRatesResponse,
  InflationCorrectionResponse,
  InternationalPurchaseResponse,
  LatestRatesResponse,
  MarketAssetDetailResponse,
  MarketCategoryResponse,
  ProviderGovernanceDto,
  RealReturnResponse,
  SearchableAsset,
  SecAnnualHistoryRow,
} from "@/types/platform";

const RAW_BASE_URL = (import.meta.env.VITE_PLATFORM_API_URL || "").trim().replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 12_000;

export class PlatformApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = "PlatformApiError";
  }
}

export function getPlatformApiBaseUrl(): string {
  return RAW_BASE_URL;
}

export function isPlatformBackendConfigured(): boolean {
  return RAW_BASE_URL.length > 0;
}

function validateBaseUrl(rawUrl: string): string {
  if (!rawUrl) {
    throw new PlatformApiError(
      "backend_not_configured",
      "Meridian platform backend URL (VITE_PLATFORM_API_URL) is not configured."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new PlatformApiError("invalid_url", "Invalid platform API URL.");
  }

  const isHttps = parsed.protocol === "https:";
  const isLocalHttp =
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");

  if (!isHttps && !isLocalHttp) {
    throw new PlatformApiError("insecure_url", "Platform API URL must use HTTPS or localhost HTTP.");
  }

  return rawUrl;
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const baseUrl = validateBaseUrl(RAW_BASE_URL);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort("timeout"), timeoutMs);

  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      let errorCode = `http_${response.status}`;
      try {
        const problem = await response.json();
        if (typeof problem?.detail === "string") detail = problem.detail;
        if (typeof problem?.errorCode === "string") errorCode = problem.errorCode;
      } catch {
        // ignore non-json error body
      }
      throw new PlatformApiError(errorCode, detail, response.status);
    }

    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof PlatformApiError) {
      throw err;
    }
    if (controller.signal.aborted) {
      throw new PlatformApiError("timeout", "Request timed out or was aborted.");
    }
    throw new PlatformApiError(
      "network_error",
      "Meridian backend API could not be reached."
    );
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export interface FixedIncomeCalculationInput {
  label: string;
  productType: "Prefixed" | "PostFixedCdi" | "InflationLinked";
  currency: string;
  initialPrincipal: string;
  monthlyContribution: string;
  months: number;
  ratePercent: string;
  benchmarkAnnualRatePercent?: number | null;
  annualInflationRatePercent?: number | null;
  taxRegime: "BrazilRegressiveIr" | "Exempt" | "Custom";
  customTaxRatePercent?: number | null;
  annualFeePercent: string;
  startDate?: string;
  redemptionDate?: string;
  contributionTiming?: "EndOfPeriod" | "BeginningOfPeriod";
  contributions?: Array<{ date: string; amount: string }>;
  instrument?: "Custom" | "Cdb" | "Lci" | "Lca" | "Treasury";
  applyIof?: boolean;
}

export const platformApi = {
  getObservatoryGeography: (signal?: AbortSignal) => requestJson<ObservatoryGeography>("/api/v1/observatory/geography", { signal }),
  getObservatorySnapshot: (indicator: string, signal?: AbortSignal) => requestJson<ObservatorySnapshot>(`/api/v1/observatory/snapshot?indicator=${encodeURIComponent(indicator)}`, { signal }),
  getObservatoryCountry: (iso3: string, tab: string, signal?: AbortSignal) => requestJson<ObservatoryPanel>(`/api/v1/observatory/countries/${encodeURIComponent(iso3)}?tab=${encodeURIComponent(tab)}`, { signal }),
  getProviders: (signal?: AbortSignal) =>
    requestJson<{ items: ProviderGovernanceDto[] }>("/api/v1/providers", { signal }).then((r) => r.items),

  getLatestRates: (base = "USD", symbols?: string[], signal?: AbortSignal) => {
    const params = new URLSearchParams({ base });
    if (symbols && symbols.length > 0) params.set("symbols", symbols.join(","));
    return requestJson<LatestRatesResponse>(`/api/v1/rates/latest?${params.toString()}`, { signal });
  },

  getHistoricalRates: (
    base: string,
    quote: string,
    from: string,
    to: string,
    page = 1,
    pageSize = 100,
    signal?: AbortSignal
  ) => {
    const params = new URLSearchParams({
      base,
      quote,
      from,
      to,
      page: String(page),
      pageSize: String(pageSize),
    });
    return requestJson<HistoricalRatesResponse>(`/api/v1/rates/history?${params.toString()}`, { signal });
  },

  getAllHistoricalRates: async (
    base: string,
    quote: string,
    from: string,
    to: string,
    signal?: AbortSignal
  ): Promise<HistoricalRatesResponse> => {
    const pageSize = 200;
    const first = await platformApi.getHistoricalRates(base, quote, from, to, 1, pageSize, signal);
    const points = [...first.points];
    const totalPages = Math.min(15, Math.ceil(first.totalItems / pageSize));
    for (let page = 2; page <= totalPages; page++) {
      const next = await platformApi.getHistoricalRates(base, quote, from, to, page, pageSize, signal);
      points.push(...next.points);
    }
    return { ...first, page: 1, pageSize: points.length, points };
  },

  convertBatch: (items: Array<{ from: string; to: string; amount: string }>, signal?: AbortSignal) =>
    requestJson<BatchConvertResponse>("/api/v1/convert/batch", {
      method: "POST",
      body: JSON.stringify({ items }),
      signal,
    }),

  getEconomicIndicators: (signal?: AbortSignal) =>
    requestJson<{ items: EconomicIndicatorSummary[] }>("/api/v1/economics/indicators", { signal }).then(
      (r) => r.items
    ),

  getEconomicHistory: (
    code: string,
    from: string,
    to: string,
    page = 1,
    pageSize = 120,
    signal?: AbortSignal
  ) => {
    const params = new URLSearchParams({
      code,
      from,
      to,
      page: String(page),
      pageSize: String(pageSize),
    });
    return requestJson<EconomicHistoryResponse>(`/api/v1/economics/history?${params.toString()}`, { signal });
  },

  getAllEconomicHistory: async (
    code: string,
    from: string,
    to: string,
    signal?: AbortSignal
  ): Promise<EconomicHistoryResponse> => {
    const pageSize = 200;
    const first = await platformApi.getEconomicHistory(code, from, to, 1, pageSize, signal);
    const points = [...first.points];
    const totalPages = Math.min(15, Math.ceil(first.totalItems / pageSize));
    for (let page = 2; page <= totalPages; page++) {
      const next = await platformApi.getEconomicHistory(code, from, to, page, pageSize, signal);
      points.push(...next.points);
    }
    return { ...first, page: 1, pageSize: points.length, points };
  },

  getCommodities: (signal?: AbortSignal) =>
    requestJson<{ items: CommoditySummary[] }>("/api/v1/commodities", { signal }).then((r) => r.items),

  getCommodityHistory: (
    code: string,
    from: string,
    to: string,
    page = 1,
    pageSize = 120,
    signal?: AbortSignal
  ) => {
    const params = new URLSearchParams({
      code,
      from,
      to,
      page: String(page),
      pageSize: String(pageSize),
    });
    return requestJson<CommodityHistoryResponse>(`/api/v1/commodities/history?${params.toString()}`, { signal });
  },

  getAllCommodityHistory: async (
    code: string,
    from: string,
    to: string,
    signal?: AbortSignal
  ): Promise<CommodityHistoryResponse> => {
    const pageSize = 200;
    const first = await platformApi.getCommodityHistory(code, from, to, 1, pageSize, signal);
    const points = [...first.points];
    const totalPages = Math.min(15, Math.ceil(first.totalItems / pageSize));
    for (let page = 2; page <= totalPages; page++) {
      const next = await platformApi.getCommodityHistory(code, from, to, page, pageSize, signal);
      points.push(...next.points);
    }
    return { ...first, page: 1, pageSize: points.length, points };
  },

  getCalendarEvents: (
    from: string,
    to: string,
    country?: string,
    category?: string,
    page = 1,
    pageSize = 50,
    signal?: AbortSignal,
    source?: string,
    scope?: "all" | "upcoming" | "past"
  ) => {
    const params = new URLSearchParams({
      from,
      to,
      page: String(page),
      pageSize: String(pageSize),
    });
    if (country) params.set("country", country);
    if (category) params.set("category", category);
    if (source) params.set("source", source);
    if (scope && scope !== "all") params.set("scope", scope);
    return requestJson<EconomicCalendarResponse>(`/api/v1/calendar/events?${params.toString()}`, { signal });
  },

  getMarketCategory: (category: string, signal?: AbortSignal) =>
    requestJson<MarketCategoryResponse>(`/api/v1/markets/${encodeURIComponent(category)}`, { signal }),

  getMarketAssetDetail: (
    category: string,
    symbol: string,
    from: string,
    to: string,
    signal?: AbortSignal
  ) => {
    const params = new URLSearchParams({ from, to });
    return requestJson<MarketAssetDetailResponse>(
      `/api/v1/markets/${encodeURIComponent(category)}/${encodeURIComponent(symbol)}?${params.toString()}`,
      { signal }
    );
  },

  searchAssets: (q: string, assetClass?: string, limit = 20, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q, limit: String(limit) });
    if (assetClass) params.set("assetClass", assetClass);
    return requestJson<{ items: SearchableAsset[] }>(`/api/v1/assets/search?${params.toString()}`, { signal }).then(
      (r) => r.items
    );
  },

  getUsFundamentals: (symbol: string, signal?: AbortSignal) =>
    requestJson<{
      symbol: string;
      cik: string;
      entityName: string;
      fetchedAtUtc: string;
      provider: string;
      attribution: string;
      sourceUrl: string;
      methodologyNote?: string | null;
      metrics: Array<{
        tag: string;
        labelPtBr: string;
        labelEnUs: string;
        unit: string;
        value: number;
        endDate: string;
        fiscalPeriod: string;
        form: string;
        fiscalYear?: number | null;
      }>;
      annualHistory?: SecAnnualHistoryRow[] | null;
    }>(`/api/v1/fundamentals/us/${encodeURIComponent(symbol)}`, { signal }, 25_000),

  searchBrCompanies: (q = "", limit = 20, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q, limit: String(limit) });
    return requestJson<{ items: CvmCompanySummary[] }>(`/api/v1/fundamentals/br?${params.toString()}`, { signal }, 25_000).then(
      (r) => r.items
    );
  },

  getBrFundamentals: (cvmCode: string, signal?: AbortSignal) =>
    requestJson<CvmCompanyFundamentals>(`/api/v1/fundamentals/br/${encodeURIComponent(cvmCode)}`, { signal }, 45_000),

  calculateCompoundInterest: (payload: {
    initialPrincipal: string;
    monthlyContribution: string;
    currency: string;
    ratePercent: string;
    ratePeriodicity: "Annual" | "Monthly";
    months: number;
    contributionTiming?: "EndOfPeriod" | "BeginningOfPeriod";
  }) =>
    requestJson<CompoundInterestResponse>("/api/v1/calculators/compound-interest", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  simulateFixedIncome: (payload: FixedIncomeCalculationInput) =>
    requestJson<FixedIncomeResponse>("/api/v1/calculators/fixed-income", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  compareInvestments: (scenarios: FixedIncomeCalculationInput[]) =>
    requestJson<CompareInvestmentsResponse>("/api/v1/calculators/compare-investments", {
      method: "POST",
      body: JSON.stringify({ scenarios }),
    }),

  calculateInflation: (payload: {
    amount: string;
    currency: string;
    startDate: string;
    endDate: string;
  }) =>
    requestJson<InflationCorrectionResponse>("/api/v1/calculators/inflation", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  calculateRealReturn: (payload: {
    nominalReturnPercent: string;
    inflationPercent: string;
  }) =>
    requestJson<RealReturnResponse>("/api/v1/calculators/real-return", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  calculateInternationalPurchase: (payload: {
    foreignAmount: string;
    foreignCurrency: string;
    targetCurrency: string;
    customExchangeRate?: number | null;
    spreadPercent: string;
    fixedFee: string;
    percentageFeePercent: string;
    taxPercent: string;
  }) =>
    requestJson<InternationalPurchaseResponse>("/api/v1/calculators/international-purchase", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
