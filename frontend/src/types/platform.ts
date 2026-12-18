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
  configurationState?: "Enabled" | "Disabled" | "CredentialRequired" | "LicenseRestricted" | string;
  healthStatus?:
    | "Operational"
    | "PartiallyOperational"
    | "TemporarilyUnavailable"
    | "StaleData"
    | "RateLimitReached"
    | "NotYetValidated"
    | string;
  lastAttemptAtUtc?: string | null;
  lastSuccessAtUtc?: string | null;
  lastValidObservationDate?: string | null;
  freshnessState?: string | null;
  knownLimitation?: string | null;
}

export interface CvmCompanySummary {
  cvmCode: string;
  cnpj: string;
  legalName: string;
  sector: string;
  status: string;
  registrationCategory: string;
  sourceUrl: string;
  attribution: string;
  tradingMarkets?: string;
}

export interface CvmFinancialPeriod {
  referenceDate: string;
  documentType: string;
  statementScope: string;
  version: number;
  currency: string;
  originalScale: string;
  revenue?: number | null;
  operatingIncome?: number | null;
  netIncome?: number | null;
  totalAssets?: number | null;
  totalLiabilities?: number | null;
  shareholdersEquity?: number | null;
  netMarginPercent?: number | null;
  roePercent?: number | null;
  debtToAssetsPercent?: number | null;
}

export interface CvmCompanyFundamentals {
  cvmCode: string;
  cnpj: string;
  legalName: string;
  sector: string;
  tradingMarkets: string;
  registrationCategory: string;
  fetchedAtUtc: string;
  provider: string;
  attribution: string;
  sourceUrl: string;
  methodologyNote: string;
  periods: CvmFinancialPeriod[];
}

export interface SecAnnualHistoryRow {
  fiscalYear: number;
  endDate: string;
  form: string;
  revenue?: number | null;
  operatingIncome?: number | null;
  netIncome?: number | null;
  totalAssets?: number | null;
  totalLiabilities?: number | null;
  stockholdersEquity?: number | null;
}

export interface MarketOhlcBarDto {
  timestamp: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume?: string | null;
  provider: string;
}

export interface MarketAssetDetailResponse {
  canonicalId: string;
  isAvailable: boolean;
  unavailabilityReason?: string | null;
  provider?: ProviderGovernanceDto | null;
  quote?: MarketAssetQuote | null;
  history: MarketOhlcBarDto[];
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
  calendarDays: number;
  startDate: string;
  redemptionDate: string;
  estimatedIof: string;
  lots: Array<{
    applicationDate: string;
    holdingDays: number;
    principal: string;
    grossInterest: string;
    fees: string;
    taxableGain: string;
    taxRatePercent: string;
    incomeTax: string;
    iof: string;
    netInterest: string;
    netBalance: string;
  }>;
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


export interface ObservatoryCountry {
  iso3: string; iso2: string; namePt: string; nameEn: string; region: string; currencies: string[];
  lat: number; lng: number; hasGeometry: boolean; worldBank: boolean; euroArea: boolean;
}
export interface ObservatoryIndicator {
  id: string; sourceCode: string; namePt: string; nameEn: string; unit: string; kind: string;
  scale: "log" | "linear"; tab: string; providerSlug: string; sourceUrl: string; license: string; methodology: string; isLayer: boolean;
}
export interface ObservatoryValue {
  value: string; unit: string; period: string; referenceDate: string; syncedAtUtc: string; frequency: string;
  provider: string; sourceSeries: string; sourceUrl: string; license: string; methodology: string; kind: string;
  sourceStatus: string | null; isStale: boolean; isLagged: boolean;
}
export interface FinancialCentre { city: string; iso3: string; exchange: string; symbol: string; lat: number; lng: number; source: string }
export interface CountryFeature { type: "Feature"; properties: { iso3: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] } }
export interface ObservatoryGeography { type: "FeatureCollection"; countries: ObservatoryCountry[]; features: CountryFeature[]; centres: FinancialCentre[]; source: string; validatedAt: string }
export interface ObservatorySnapshot {
  indicator: ObservatoryIndicator; layers: ObservatoryIndicator[]; countries: ObservatoryCountry[]; values: Record<string, ObservatoryValue>;
  coverage: number; eligibleEconomies: number; minValue: string | null; maxValue: string | null; earliestPeriod: string | null; latestPeriod: string | null;
}
export interface ObservatoryPanel {
  country: ObservatoryCountry; tab: string; indicators: Record<string, ObservatoryValue | null>; gdpHistory: ObservatoryValue[];
  centres: FinancialCentre[]; fx: { currency: string; rate: string; referenceDate: string; syncedAtUtc: string; provider: string; unit: string; frequency: string; isStale: boolean; history: { date: string; value: string }[] }[];
  bilateralStatus: string; definitions: ObservatoryIndicator[];
}
