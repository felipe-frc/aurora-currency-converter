using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.Common;
using Aurora.Domain.MarketData;

namespace Aurora.Application.Commodities;

public sealed record CommodityHistoryPage(
    string CommodityCode,
    string CanonicalId,
    string NamePtBr,
    string NameEnUs,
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
    IReadOnlyList<(DateOnly ReferenceDate, decimal Value)> Points);

public sealed class CommodityService
{
    private static readonly TimeSpan LatestCacheTtl = TimeSpan.FromHours(6);
    private readonly IPlatformDataStore _store;
    private readonly IFinancialCache _cache;
    private readonly IReadOnlyList<ICommodityProvider> _providers;

    public CommodityService(
        IPlatformDataStore store,
        IFinancialCache cache,
        IEnumerable<ICommodityProvider> providers)
    {
        _store = store;
        _cache = cache;
        _providers = providers.ToArray();
    }

    public async Task<IReadOnlyList<CommodityObservation>> GetLatestCommoditiesAsync(CancellationToken cancellationToken)
    {
        var result = await _cache.GetOrCreateAsync(
            "commodities:latest",
            LatestCacheTtl,
            async ct =>
            {
                var persisted = await _store.GetLatestCommoditiesAsync(ct);
                var freshnessCutoff = DateTimeOffset.UtcNow.Subtract(LatestCacheTtl);
                var freshCodes = persisted
                    .Where(o => o.IngestedAtUtc >= freshnessCutoff)
                    .Select(o => o.CommodityCode)
                    .ToHashSet(StringComparer.OrdinalIgnoreCase);

                var expectedCodes = _providers
                    .Where(p => p.IsEnabled)
                    .SelectMany(p => p.SupportedSeries)
                    .Select(s => s.CommodityCode)
                    .ToHashSet(StringComparer.OrdinalIgnoreCase);

                if (expectedCodes.Count > 0 && !expectedCodes.IsSubsetOf(freshCodes))
                {
                    var today = DateOnly.FromDateTime(DateTime.UtcNow);
                    var from = today.AddMonths(-18);
                    var fetched = new List<CommodityObservation>();

                    foreach (var provider in _providers.Where(p => p.IsEnabled))
                    {
                        foreach (var series in provider.SupportedSeries)
                        {
                            if (freshCodes.Contains(series.CommodityCode))
                            {
                                continue;
                            }

                            try
                            {
                                var obs = await provider.FetchObservationsAsync(series.CommodityCode, from, today, ct);
                                fetched.AddRange(obs);
                            }
                            catch (ExternalProviderException)
                            {
                                // Degrade gracefully per series without inventing data
                            }
                        }
                    }

                    if (fetched.Count > 0)
                    {
                        await _store.UpsertCommodityObservationsAsync(fetched, ct);
                        persisted = await _store.GetLatestCommoditiesAsync(ct);
                    }
                }

                return persisted;
            },
            cancellationToken);

        var expected = _providers
            .Where(p => p.IsEnabled)
            .SelectMany(p => p.SupportedSeries)
            .Select(s => s.CommodityCode)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var present = result.Select(r => r.CommodityCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (expected.Count > 0 && !expected.IsSubsetOf(present))
        {
            await _cache.RemoveAsync("commodities:latest", cancellationToken);
        }

        return result;
    }

    public async Task<CommodityHistoryPage> GetCommodityHistoryAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(commodityCode))
        {
            throw new DomainException("invalid_commodity", "Commodity code is required.");
        }

        if (fromDate > toDate)
        {
            throw new DomainException("invalid_date_range", "Parameter 'from' must be earlier than or equal to 'to'.");
        }

        if (toDate.DayNumber - fromDate.DayNumber > 3660)
        {
            throw new DomainException("date_range_too_large", "Commodity history range cannot exceed 10 years.");
        }

        if (page < 1)
        {
            throw new DomainException("invalid_pagination", "Page must be >= 1.");
        }

        if (pageSize is < 1 or > 200)
        {
            throw new DomainException("invalid_pagination", "PageSize must be between 1 and 200.");
        }

        var normalizedCode = commodityCode.Trim().ToUpperInvariant();
        var provider = _providers.FirstOrDefault(p =>
            p.IsEnabled &&
            p.SupportedSeries.Any(s => string.Equals(s.CommodityCode, normalizedCode, StringComparison.OrdinalIgnoreCase)));

        var descriptor = provider?.SupportedSeries.FirstOrDefault(s =>
            string.Equals(s.CommodityCode, normalizedCode, StringComparison.OrdinalIgnoreCase));

        var coverage = await _store.GetCommodityHistoryCoverageAsync(normalizedCode, fromDate, toDate, cancellationToken);
        var needsBackfill = provider is not null &&
                            (coverage.Count == 0 ||
                             coverage.MinDate is null ||
                             coverage.MaxDate is null ||
                             coverage.MinDate.Value > fromDate.AddDays(45) ||
                             coverage.MaxDate.Value < toDate.AddDays(-45));

        if (needsBackfill && provider is not null)
        {
            try
            {
                var fetched = await provider.FetchObservationsAsync(normalizedCode, fromDate, toDate, cancellationToken);
                if (fetched.Count > 0)
                {
                    await _store.UpsertCommodityObservationsAsync(fetched, cancellationToken);
                }
            }
            catch (ExternalProviderException) when (coverage.Count > 0)
            {
                // Serve existing persisted observations if upstream is temporarily unavailable
            }
        }

        var (items, totalCount) = await _store.GetCommodityHistoryPageAsync(
            normalizedCode,
            fromDate,
            toDate,
            page,
            pageSize,
            cancellationToken);

        if (totalCount == 0 && descriptor is null)
        {
            throw new DomainException("commodity_not_found", $"Commodity series '{normalizedCode}' was not found or its provider is not enabled.");
        }

        var first = items.FirstOrDefault();
        var hasInternalGaps = DetectInternalGaps(items, descriptor?.Frequency ?? first?.Frequency ?? DataGranularity.Monthly);

        return new CommodityHistoryPage(
            normalizedCode,
            descriptor?.CanonicalId ?? first?.CanonicalId ?? $"CMDTY:GLOBAL:{normalizedCode}",
            descriptor?.NamePtBr ?? first?.NamePtBr ?? normalizedCode,
            descriptor?.NameEnUs ?? first?.NameEnUs ?? normalizedCode,
            descriptor?.Category ?? first?.Category ?? "Composite",
            descriptor?.Unit ?? first?.Unit ?? "Index",
            descriptor?.Currency ?? first?.Currency ?? "USD",
            descriptor?.PriceType ?? first?.PriceType ?? "ReferenceIndex",
            (descriptor?.Frequency ?? first?.Frequency ?? DataGranularity.Monthly).ToString().ToLowerInvariant(),
            descriptor?.Provider ?? first?.Provider ?? "Unknown",
            descriptor?.Attribution ?? first?.Attribution ?? string.Empty,
            page,
            pageSize,
            totalCount,
            hasInternalGaps,
            items.Select(i => (i.ReferenceDate, i.Value)).ToArray());
    }

    private static bool DetectInternalGaps(IReadOnlyList<CommodityObservation> items, DataGranularity frequency)
    {
        if (items.Count < 2)
        {
            return false;
        }

        var maxAllowedDays = frequency switch
        {
            DataGranularity.Daily => 7,
            DataGranularity.Weekly => 14,
            DataGranularity.Monthly => 45,
            DataGranularity.Quarterly => 105,
            _ => 60,
        };

        for (var i = 1; i < items.Count; i++)
        {
            var gap = Math.Abs(items[i].ReferenceDate.DayNumber - items[i - 1].ReferenceDate.DayNumber);
            if (gap > maxAllowedDays)
            {
                return true;
            }
        }

        return false;
    }
}
