using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Application.Abstractions;

public sealed record CommoditySeriesDescriptor(
    string CommodityCode,
    string CanonicalId,
    string SourceSeriesCode,
    string NamePtBr,
    string NameEnUs,
    string Category,
    string Unit,
    string Currency,
    string PriceType,
    DataGranularity Frequency,
    string Provider,
    string Attribution);

public interface ICommodityProvider
{
    string ProviderSlug { get; }
    bool IsEnabled { get; }
    ProviderGovernanceInfo GovernanceInfo { get; }
    IReadOnlyCollection<CommoditySeriesDescriptor> SupportedSeries { get; }

    Task<IReadOnlyList<CommodityObservation>> FetchObservationsAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken);
}

public interface IEconomicCalendarProvider
{
    string ProviderSlug { get; }
    bool IsEnabled { get; }
    ProviderGovernanceInfo GovernanceInfo { get; }

    Task<IReadOnlyList<EconomicCalendarEvent>> FetchEventsAsync(
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken);
}

public interface IMarketAssetProvider
{
    string ProviderSlug { get; }
    string MarketCategory { get; }
    bool IsEnabled { get; }
    ProviderGovernanceInfo GovernanceInfo { get; }

    Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken);
}

public interface IProviderGovernanceRegistry
{
    IReadOnlyList<ProviderGovernanceInfo> GetAllProviders();
}

public interface IPlatformDataStore
{
    Task<IReadOnlyList<CommodityObservation>> GetLatestCommoditiesAsync(CancellationToken cancellationToken);

    Task<(IReadOnlyList<CommodityObservation> Items, int TotalCount)> GetCommodityHistoryPageAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        int page,
        int pageSize,
        CancellationToken cancellationToken);

    Task<(DateOnly? MinDate, DateOnly? MaxDate, int Count)> GetCommodityHistoryCoverageAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken);

    Task<int> UpsertCommodityObservationsAsync(
        IReadOnlyCollection<CommodityObservation> observations,
        CancellationToken cancellationToken);

    Task<(IReadOnlyList<EconomicCalendarEvent> Items, int TotalCount)> GetCalendarEventsPageAsync(
        DateOnly fromDate,
        DateOnly toDate,
        string? countryCode,
        string? category,
        int page,
        int pageSize,
        CancellationToken cancellationToken,
        string? source = null,
        string? scope = null);

    Task<int> UpsertCalendarEventsAsync(
        IReadOnlyCollection<EconomicCalendarEvent> events,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<MarketAssetSnapshot>> GetMarketSnapshotsAsync(
        string category,
        CancellationToken cancellationToken);

    Task<int> UpsertMarketSnapshotsAsync(
        IReadOnlyCollection<MarketAssetSnapshot> snapshots,
        CancellationToken cancellationToken);
}
