using Aurora.Application.Abstractions;
using Aurora.Domain.Common;
using Aurora.Domain.MarketData;

namespace Aurora.Application.Calendar;

public sealed record EconomicCalendarPage(
    DateOnly FromDate,
    DateOnly ToDate,
    string? CountryFilter,
    string? CategoryFilter,
    int Page,
    int PageSize,
    int TotalItems,
    IReadOnlyList<EconomicCalendarEvent> Items);

public sealed class EconomicCalendarService
{
    private static readonly TimeSpan SyncCacheTtl = TimeSpan.FromHours(2);
    private readonly IPlatformDataStore _store;
    private readonly IFinancialCache _cache;
    private readonly IReadOnlyList<IEconomicCalendarProvider> _providers;

    public EconomicCalendarService(
        IPlatformDataStore store,
        IFinancialCache cache,
        IEnumerable<IEconomicCalendarProvider> providers)
    {
        _store = store;
        _cache = cache;
        _providers = providers.ToArray();
    }

    public async Task<EconomicCalendarPage> GetEventsAsync(
        DateOnly fromDate,
        DateOnly toDate,
        string? countryCode,
        string? category,
        int page,
        int pageSize,
        CancellationToken cancellationToken,
        string? source = null,
        string? scope = null)
    {
        if (fromDate > toDate)
        {
            throw new DomainException("invalid_date_range", "Parameter 'from' must be earlier than or equal to 'to'.");
        }

        if (toDate.DayNumber - fromDate.DayNumber > 366)
        {
            throw new DomainException("date_range_too_large", "Calendar range cannot exceed 366 days.");
        }

        if (page < 1)
        {
            throw new DomainException("invalid_pagination", "Page must be >= 1.");
        }

        if (pageSize is < 1 or > 100)
        {
            throw new DomainException("invalid_pagination", "PageSize must be between 1 and 100.");
        }

        var normalizedCountry = string.IsNullOrWhiteSpace(countryCode) ? null : countryCode.Trim().ToUpperInvariant();
        var normalizedCategory = string.IsNullOrWhiteSpace(category) ? null : category.Trim();
        var normalizedSource = string.IsNullOrWhiteSpace(source) ? null : source.Trim();
        var normalizedScope = string.IsNullOrWhiteSpace(scope) ? null : scope.Trim().ToLowerInvariant();

        var cacheKey = $"calendar:sync:v2:{fromDate:yyyyMMdd}:{toDate:yyyyMMdd}";
        await _cache.GetOrCreateAsync(
            cacheKey,
            SyncCacheTtl,
            async ct =>
            {
                var fetched = new List<EconomicCalendarEvent>();
                foreach (var provider in _providers.Where(p => p.IsEnabled))
                {
                    try
                    {
                        var events = await provider.FetchEventsAsync(fromDate, toDate, ct);
                        fetched.AddRange(events);
                    }
                    catch (ExternalProviderException)
                    {
                        // Serve persisted events if upstream calendar is temporarily unreachable
                    }
                }

                if (fetched.Count > 0)
                {
                    await _store.UpsertCalendarEventsAsync(fetched, ct);
                }

                return "synced";
            },
            cancellationToken);

        var pageCacheKey = $"calendar:page:v1:{fromDate:yyyyMMdd}:{toDate:yyyyMMdd}:{normalizedCountry ?? "*"}:{normalizedCategory ?? "*"}:{normalizedSource ?? "*"}:{normalizedScope ?? "*"}:{page}:{pageSize}";
        return await _cache.GetOrCreateAsync(
            pageCacheKey,
            TimeSpan.FromMinutes(15),
            async ct =>
            {
                var (items, totalCount) = await _store.GetCalendarEventsPageAsync(
                    fromDate,
                    toDate,
                    normalizedCountry,
                    normalizedCategory,
                    page,
                    pageSize,
                    ct,
                    normalizedSource,
                    normalizedScope);

                return new EconomicCalendarPage(
                    fromDate,
                    toDate,
                    normalizedCountry,
                    normalizedCategory,
                    page,
                    pageSize,
                    totalCount,
                    items);
            },
            cancellationToken);
    }
}
