export type LocalizedMap = Record<string, string>;

export interface ProviderGovernanceDto {
  slug: string;
  displayName: string;
  category: string;
  operationalState: "Active" | "CredentialRequired" | "LicenseRestricted" | "Degraded" | string;
  requiresApiKey: boolean;
  allowsPublicDisplay: boolean;
  allowsRedistribution: boolean;
  licenseSummary: string;
  attributionText: string;
  documentationUrl: string;
  rateLimitSummary: string;
  unavailabilityReason?: string | null;
}

export interface LatestRatesResponse {
  base: string;
  quoteTimestamp: string;
  ingestedAtUtc: string;
  provider: string;
  updateFrequency: string;
  isStale: boolean;
  rates: Record<string, string>;
}

export interface HistoricalRatePoint {
  referenceDate: string;
  rate: string;
}

export interface HistoricalRatesResponse {
  base: string;
  quote: string;
  provider: string;
  granularity: string;
  page: number;
  pageSize: number;
  totalItems: number;
  points: HistoricalRatePoint[];
}

export interface BatchConvertResponse {
  items: Array<{
    from: string;
    to: string;
    amount: string;
    convertedAmount: string;
    rate: string;
    minorUnits: number;
    roundingPolicy: string;
    quoteTimestamp: string;
    provider: string;
    isStale: boolean;
    resolutionMode: string;
  }>;
}

export interface EconomicIndicatorSummary {
  code: string;
  sourceSeriesCode: string;
  country: string;
  names: LocalizedMap;
  unit: string;
  frequency: string;
  value: string;
  referenceDate: string;
  ingestedAtUtc: string;
  provider: string;
  attribution: string;
}

export interface EconomicHistoryResponse {
  indicatorCode: string;
  names: LocalizedMap;
  unit: string;
  frequency: string;
  provider: string;
  attribution: string;
  page: number;
  pageSize: number;
  totalItems: number;
  points: Array<{ referenceDate: string; value: string }>;
}

export interface CommoditySummary {
  code: string;
  canonicalId: string;
  names: LocalizedMap;
  category: string;
  unit: string;
  currency: string;
  priceType: string;
  frequency: string;
  value: string;
  referenceDate: string;
  ingestedAtUtc: string;
  provider: string;
  attribution: string;
}

export interface CommodityHistoryResponse {
  code: string;
  canonicalId: string;
  names: LocalizedMap;
  category: string;
  unit: string;
  currency: string;
  priceType: string;
  frequency: string;
  provider: string;
  attribution: string;
  page: number;
  pageSize: number;
  totalItems: number;
  hasInternalGaps: boolean;
  points: Array<{ referenceDate: string; value: string }>;
}

export interface EconomicCalendarEvent {
  id: string;
  title: string;
  country: string;
  category: string;
  scheduledAtUtc: string;
  timeZoneId: string;
  actual?: string | null;
  previous?: string | null;
  forecast?: string | null;
  unit?: string | null;
  sourceName: string;
  sourceUrl?: string | null;
  ingestedAtUtc: string;
}

export interface EconomicCalendarResponse {
  from: string;
  to: string;
  country?: string | null;
  category?: string | null;
  page: number;
  pageSize: number;
  totalItems: number;
  items: EconomicCalendarEvent[];
}

export interface MarketAssetQuote {
  canonicalId: string;
  assetClass: string;
  market: string;
  symbol: string;
  name: string;
  category: string;
  tradingCurrency: string;
  price: string;
  change?: string | null;
  changePercent?: string | null;
  volume?: string | null;
  marketCap?: string | null;
  open?: string | null;
  high?: string | null;
  low?: string | null;
  close?: string | null;
  quoteTimestamp: string;
  ingestedAtUtc: string;
  granularity: string;
  validityState: string;
  provider: string;
  attribution: string;
}

export interface MarketCategoryResponse {
  category: string;
  isAvailable: boolean;
  unavailabilityReason?: string | null;
  provider?: ProviderGovernanceDto | null;
  items: MarketAssetQuote[];
}

export interface SearchableAsset {
  canonicalId: string;
  assetClass: string;
  market: string;
  symbol: string;
  names: LocalizedMap;
  tradingCurrency?: string | null;
  provider: string;
  isAvailable: boolean;
}

export interface EvolutionPoint {
  month: number;
  totalContributed: string;
  accumulatedInterest: string;
  balance: string;
}

export interface CompoundInterestResponse {
  currency: string;
  initialPrincipal: string;
  monthlyContribution: string;
  effectiveAnnualRatePercent: string;
  effectiveMonthlyRatePercent: string;
  months: number;
  totalContributed: string;
  totalInterest: string;
  finalBalance: string;
  evolution: EvolutionPoint[];
  methodologyNote: string;
}

export interface FixedIncomeResponse {
  label: string;
  productType: string;
  currency: string;
  months: number;
  approximateDays: number;
  effectiveGrossAnnualRatePercent: string;
  appliedTaxRatePercent: string;
  totalContributed: string;
  grossFinalBalance: string;
  grossInterest: string;
  estimatedTax: string;
  estimatedFees: string;
  netFinalBalance: string;
  netInterest: string;
  grossReturnPercent: string;
  netReturnPercent: string;
  evolution: EvolutionPoint[];
  methodologyNote: string;
}

export interface CompareInvestmentsResponse {
  scenarios: FixedIncomeResponse[];
  bestNetScenarioLabel: string;
  methodologyNote: string;
}

export interface InflationCorrectionResponse {
  currency: string;
  originalAmount: string;
  correctedAmount: string;
  accumulatedInflationPercent: string;
  purchasingPowerRemainingPercent: string;
  startDate: string;
  endDate: string;
  monthsCount: number;
  sourceProvider: string;
  series: Array<{
    referenceDate: string;
    monthlyRatePercent: string;
    accumulatedFactor: string;
    correctedAmount: string;
  }>;
  methodologyNote: string;
}

export interface RealReturnResponse {
  nominalReturnPercent: string;
  inflationPercent: string;
  realReturnPercent: string;
  formula: string;
  methodologyNote: string;
}

export interface InternationalPurchaseResponse {
  foreignCurrency: string;
  targetCurrency: string;
  foreignAmount: string;
  baseExchangeRate: string;
  spreadPercent: string;
  effectiveRateWithSpread: string;
  baseConvertedAmount: string;
  spreadCost: string;
  feeCost: string;
  taxPercent: string;
  taxCost: string;
  totalCost: string;
  allInEffectiveRate: string;
  methodologyNote: string;
}

export interface PortalFavoriteItem {
  canonicalId: string;
  symbol: string;
  name: string;
  assetClass: string;
  route: string;
  addedAt: string;
}
