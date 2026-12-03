using System.Text.Json.Serialization;

namespace Aurora.Api.Contracts;

public sealed record ProviderGovernanceDto(
    string Slug,
    string DisplayName,
    string Category,
    string OperationalState,
    bool RequiresApiKey,
    bool AllowsPublicDisplay,
    bool AllowsRedistribution,
    string LicenseSummary,
    string AttributionText,
    string DocumentationUrl,
    string RateLimitSummary,
    string? UnavailabilityReason,
    string ConfigurationState = "Enabled",
    string HealthStatus = "NotYetValidated",
    DateTimeOffset? LastAttemptAtUtc = null,
    DateTimeOffset? LastSuccessAtUtc = null,
    string? LastValidObservationDate = null,
    string? FreshnessState = null,
    string? KnownLimitation = null);

public sealed record ProvidersGovernanceResponseDto(IReadOnlyList<ProviderGovernanceDto> Items);

public sealed record CommoditySummaryDto(
    string Code,
    string CanonicalId,
    IReadOnlyDictionary<string, string> Names,
    string Category,
    string Unit,
    string Currency,
    string PriceType,
    string Frequency,
    string Value,
    string ReferenceDate,
    DateTimeOffset IngestedAtUtc,
    string Provider,
    string Attribution);

public sealed record CommoditiesListResponseDto(IReadOnlyList<CommoditySummaryDto> Items);

public sealed record CommodityHistoryPointDto(string ReferenceDate, string Value);

public sealed record CommodityHistoryResponseDto(
    string Code,
    string CanonicalId,
    IReadOnlyDictionary<string, string> Names,
    string Category,
    string Unit,
    string Currency,
    string PriceType,
    string Frequency,
    string Provider,
    string Attribution,
    int Page,
    int PageSize,
    int TotalItems,
    bool HasInternalGaps,
    IReadOnlyList<CommodityHistoryPointDto> Points);

public sealed record EconomicCalendarEventDto(
    string Id,
    string Title,
    string Country,
    string Category,
    DateTimeOffset ScheduledAtUtc,
    string TimeZoneId,
    string? Actual,
    string? Previous,
    string? Forecast,
    string? Unit,
    string SourceName,
    string? SourceUrl,
    DateTimeOffset IngestedAtUtc);

public sealed record EconomicCalendarResponseDto(
    string From,
    string To,
    string? Country,
    string? Category,
    int Page,
    int PageSize,
    int TotalItems,
    IReadOnlyList<EconomicCalendarEventDto> Items);

public sealed record MarketAssetQuoteDto(
    string CanonicalId,
    string AssetClass,
    string Market,
    string Symbol,
    string Name,
    string Category,
    string TradingCurrency,
    string Price,
    string? Change,
    string? ChangePercent,
    string? Volume,
    string? MarketCap,
    string? Open,
    string? High,
    string? Low,
    string? Close,
    DateTimeOffset QuoteTimestamp,
    DateTimeOffset IngestedAtUtc,
    string Granularity,
    string ValidityState,
    string Provider,
    string Attribution);

public sealed record MarketCategoryResponseDto(
    string Category,
    bool IsAvailable,
    string? UnavailabilityReason,
    ProviderGovernanceDto? Provider,
    IReadOnlyList<MarketAssetQuoteDto> Items);

public sealed record MarketOhlcBarDto(
    DateTimeOffset Timestamp,
    string Open,
    string High,
    string Low,
    string Close,
    string? Volume,
    string Provider);

public sealed record MarketAssetDetailResponseDto(
    string CanonicalId,
    bool IsAvailable,
    string? UnavailabilityReason,
    ProviderGovernanceDto? Provider,
    MarketAssetQuoteDto? Quote,
    IReadOnlyList<MarketOhlcBarDto> History);

public sealed record SearchableAssetDto(
    string CanonicalId,
    string AssetClass,
    string Market,
    string Symbol,
    IReadOnlyDictionary<string, string> Names,
    string? TradingCurrency,
    string Provider,
    bool IsAvailable);

public sealed record AssetSearchResponseDto(IReadOnlyList<SearchableAssetDto> Items);

public sealed record EvolutionPointDto(
    int Month,
    string TotalContributed,
    string AccumulatedInterest,
    string Balance);

public sealed record CompoundInterestRequestDto(
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal InitialPrincipal,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal MonthlyContribution,
    string Currency,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal RatePercent,
    string RatePeriodicity,
    int Months,
    string? ContributionTiming = null);

public sealed record CompoundInterestResponseDto(
    string Currency,
    string InitialPrincipal,
    string MonthlyContribution,
    string EffectiveAnnualRatePercent,
    string EffectiveMonthlyRatePercent,
    int Months,
    string TotalContributed,
    string TotalInterest,
    string FinalBalance,
    IReadOnlyList<EvolutionPointDto> Evolution,
    string MethodologyNote);

public sealed record FixedIncomeRequestDto(
    string Label,
    string ProductType,
    string Currency,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal InitialPrincipal,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal MonthlyContribution,
    int Months,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal RatePercent,
    decimal? BenchmarkAnnualRatePercent,
    decimal? AnnualInflationRatePercent,
    string TaxRegime,
    decimal? CustomTaxRatePercent,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal AnnualFeePercent,
    DateOnly? StartDate = null,
    DateOnly? RedemptionDate = null,
    string? ContributionTiming = null,
    IReadOnlyList<DatedContributionDto>? Contributions = null,
    string Instrument = "Custom",
    bool ApplyIof = true);

public sealed record DatedContributionDto(DateOnly Date,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal Amount);

public sealed record FixedIncomeLotDto(string ApplicationDate, int HoldingDays, string Principal,
    string GrossInterest, string Fees, string TaxableGain, string TaxRatePercent,
    string IncomeTax, string Iof, string NetInterest, string NetBalance);

public sealed record FixedIncomeResponseDto(
    string Label,
    string ProductType,
    string Currency,
    int Months,
    int CalendarDays,
    string EffectiveGrossAnnualRatePercent,
    string AppliedTaxRatePercent,
    string TotalContributed,
    string GrossFinalBalance,
    string GrossInterest,
    string EstimatedTax,
    string EstimatedFees,
    string NetFinalBalance,
    string NetInterest,
    string GrossReturnPercent,
    string NetReturnPercent,
    IReadOnlyList<EvolutionPointDto> Evolution,
    string MethodologyNote,
    string StartDate,
    string RedemptionDate,
    string EstimatedIof,
    IReadOnlyList<FixedIncomeLotDto> Lots);

public sealed record InflationCorrectionRequestDto(
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal Amount,
    string Currency,
    string StartDate,
    string EndDate);

public sealed record InflationPeriodPointDto(
    string ReferenceDate,
    string MonthlyRatePercent,
    string AccumulatedFactor,
    string CorrectedAmount);

public sealed record InflationCorrectionResponseDto(
    string Currency,
    string OriginalAmount,
    string CorrectedAmount,
    string AccumulatedInflationPercent,
    string PurchasingPowerRemainingPercent,
    string StartDate,
    string EndDate,
    int MonthsCount,
    string SourceProvider,
    IReadOnlyList<InflationPeriodPointDto> Series,
    string MethodologyNote);

public sealed record RealReturnRequestDto(
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal NominalReturnPercent,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal InflationPercent);

public sealed record RealReturnResponseDto(
    string NominalReturnPercent,
    string InflationPercent,
    string RealReturnPercent,
    string Formula,
    string MethodologyNote);

public sealed record InternationalPurchaseRequestDto(
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal ForeignAmount,
    string ForeignCurrency,
    string TargetCurrency,
    decimal? CustomExchangeRate,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal SpreadPercent,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal FixedFee,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal PercentageFeePercent,
    [property: JsonConverter(typeof(FlexibleDecimalJsonConverter))] decimal TaxPercent);

public sealed record InternationalPurchaseResponseDto(
    string ForeignCurrency,
    string TargetCurrency,
    string ForeignAmount,
    string BaseExchangeRate,
    string SpreadPercent,
    string EffectiveRateWithSpread,
    string BaseConvertedAmount,
    string SpreadCost,
    string FeeCost,
    string TaxPercent,
    string TaxCost,
    string TotalCost,
    string AllInEffectiveRate,
    string MethodologyNote);

public sealed record CompareInvestmentsRequestDto(IReadOnlyList<FixedIncomeRequestDto> Scenarios);

public sealed record CompareInvestmentsResponseDto(
    IReadOnlyList<FixedIncomeResponseDto> Scenarios,
    string BestNetScenarioLabel,
    string MethodologyNote);
