using Aurora.Domain.Assets;

namespace Aurora.Domain.MarketData;

public enum ProviderOperationalState
{
    Active,
    CredentialRequired,
    LicenseRestricted,
    Degraded,
}

public enum ProviderConfigurationState
{
    Enabled,
    Disabled,
    CredentialRequired,
    LicenseRestricted,
}

public enum ProviderHealthStatus
{
    Operational,
    PartiallyOperational,
    TemporarilyUnavailable,
    StaleData,
    RateLimitReached,
    NotYetValidated,
}

public sealed record ProviderGovernanceInfo(
    string Slug,
    string DisplayName,
    string Category,
    ProviderOperationalState OperationalState,
    bool RequiresApiKey,
    bool AllowsPublicDisplay,
    bool AllowsRedistribution,
    string LicenseSummary,
    string AttributionText,
    string DocumentationUrl,
    string RateLimitSummary,
    string? UnavailabilityReason,
    ProviderConfigurationState ConfigurationState = ProviderConfigurationState.Enabled,
    ProviderHealthStatus HealthStatus = ProviderHealthStatus.NotYetValidated,
    DateTimeOffset? LastAttemptAtUtc = null,
    DateTimeOffset? LastSuccessAtUtc = null,
    string? LastValidObservationDate = null,
    string? FreshnessState = null,
    string? KnownLimitation = null);

public sealed record MarketAssetSnapshot(
    AssetIdentifier AssetId,
    string Name,
    string Category,
    string TradingCurrency,
    decimal Price,
    decimal? Change,
    decimal? ChangePercent,
    decimal? Volume,
    decimal? MarketCap,
    decimal? Open,
    decimal? High,
    decimal? Low,
    decimal? Close,
    DateTimeOffset QuoteTimestamp,
    DateTimeOffset IngestedAtUtc,
    DataGranularity Granularity,
    ValidityState ValidityState,
    string Provider,
    string Attribution);

public sealed record MarketOhlcBar(
    DateTimeOffset Timestamp,
    decimal Open,
    decimal High,
    decimal Low,
    decimal Close,
    decimal? Volume,
    string Provider);

public sealed record CommodityObservation(
    string CommodityCode,
    string CanonicalId,
    string NamePtBr,
    string NameEnUs,
    string Category,
    string Unit,
    string Currency,
    string PriceType,
    DataGranularity Frequency,
    decimal Value,
    DateOnly ReferenceDate,
    DateTimeOffset IngestedAtUtc,
    string Provider,
    string Attribution);

public sealed record EconomicCalendarEvent(
    string ExternalEventId,
    string Title,
    string CountryCode,
    string Category,
    DateTimeOffset ScheduledAtUtc,
    string TimeZoneId,
    string? ActualValue,
    string? PreviousValue,
    string? ForecastValue,
    string? Unit,
    string SourceName,
    string? SourceUrl,
    DateTimeOffset IngestedAtUtc);

public sealed record SearchableAssetItem(
    string CanonicalId,
    string AssetClass,
    string Market,
    string Symbol,
    string NamePtBr,
    string NameEnUs,
    string? TradingCurrency,
    string Provider,
    bool IsAvailable);
