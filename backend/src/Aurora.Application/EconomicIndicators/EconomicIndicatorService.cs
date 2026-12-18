using Aurora.Application.Abstractions;
using Aurora.Domain.Common;
using Aurora.Domain.MarketData;
using Microsoft.Extensions.Logging;

namespace Aurora.Application.EconomicIndicators;

public sealed record EconomicIndicatorsPage(
    string IndicatorCode,
    string NamePtBr,
    string NameEnUs,
    string Unit,
    string Frequency,
    string Provider,
    string Attribution,
    int Page,
    int PageSize,
    int TotalItems,
    IReadOnlyList<EconomicPointDto> Points);

public sealed record EconomicPointDto(DateOnly ReferenceDate, decimal Value);

public sealed class EconomicIndicatorService
{
    public const int MaxBcbWindowDays = 3650; // 10-year BCB SGS hard technical limit
    public const int MaxPageSize = 250;
    private static readonly TimeSpan LatestCacheTtl = TimeSpan.FromHours(1);
    private static readonly TimeSpan HistoryCacheTtl = TimeSpan.FromHours(1);

    private readonly IFinancialDataStore _store;
    private readonly IFinancialCache _cache;
    private readonly IReadOnlyList<IEconomicIndicatorProvider> _providers;
    private readonly ILogger<EconomicIndicatorService> _logger;

    public EconomicIndicatorService(
        IFinancialDataStore store,
        IFinancialCache cache,
        IEnumerable<IEconomicIndicatorProvider> providers,
        ILogger<EconomicIndicatorService> logger)
    {
        _store = store;
        _cache = cache;
        _providers = providers.ToArray();
        _logger = logger;
    }

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> GetLatestIndicatorsAsync(
        CancellationToken cancellationToken)
    {
        return await _cache.GetOrCreateAsync(
            "aurora:v1:econ:latest",
            LatestCacheTtl,
            async ct =>
            {
                var stored = await _store.GetLatestEconomicIndicatorsAsync(ct);

                // Never block user HTTP requests with sequential multi-provider external fetches
                // when durable observations are already persisted; ScheduledIngestionHostedService
                // handles background refresh without causing 15s+ frontend timeouts.
                if (stored.Count > 0)
                {
                    return stored;
                }

                var today = DateOnly.FromDateTime(DateTime.UtcNow);
                var from = today.AddDays(-180);

                // Cold-start fallback when PostgreSQL is genuinely empty: bound total wait time.
                using var coldCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                coldCts.CancelAfter(TimeSpan.FromSeconds(10));

                foreach (var provider in _providers)
                {
                    foreach (var descriptor in provider.SupportedSeries)
                    {
                        if (coldCts.IsCancellationRequested)
                        {
                            break;
                        }

                        try
                        {
                            var observations = await provider.FetchObservationsAsync(descriptor.IndicatorCode, from, today, coldCts.Token);
                            if (observations.Count > 0)
                            {
                                await _store.UpsertEconomicObservationsAsync(observations, ct);
                            }
                        }
                        catch (OperationCanceledException) when (ct.IsCancellationRequested)
                        {
                            throw;
                        }
                        catch (Exception)
                        {
                            _logger.LogWarning(
                                "Failed to refresh economic indicator {IndicatorCode} from provider {Provider}.",
                                descriptor.IndicatorCode,
                                provider.ProviderSlug);
                        }
                    }
                }

                return await _store.GetLatestEconomicIndicatorsAsync(ct);
            },
            cancellationToken);
    }

    public async Task<EconomicIndicatorsPage> GetIndicatorHistoryAsync(
        string indicatorCodeInput,
        DateOnly fromDate,
        DateOnly toDate,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(indicatorCodeInput))
        {
            throw new DomainException("invalid_indicator_code", "Indicator code is required.");
        }

        var normalizedCode = indicatorCodeInput.Trim().ToUpperInvariant();
        var descriptor = _providers
            .SelectMany(p => p.SupportedSeries)
            .FirstOrDefault(s => string.Equals(s.IndicatorCode, normalizedCode, StringComparison.Ordinal));

        if (descriptor is null)
        {
            throw new DomainException("indicator_not_found", $"Economic indicator '{normalizedCode}' is not supported.");
        }

        if (fromDate > toDate)
        {
            throw new DomainException("invalid_date_range", "'from' date must be earlier than or equal to 'to' date.");
        }

        if ((toDate.DayNumber - fromDate.DayNumber) > MaxBcbWindowDays)
        {
            throw new DomainException(
                "date_range_too_large",
                $"Economic indicator window cannot exceed {MaxBcbWindowDays} days (10 years).");
        }

        if (page < 1 || pageSize < 1 || pageSize > MaxPageSize)
        {
            throw new DomainException(
                "invalid_pagination",
                $"Page must be >= 1 and pageSize must be between 1 and {MaxPageSize}.");
        }

        var cacheKey = $"aurora:v1:econ:history:{normalizedCode}:{fromDate:yyyy-MM-dd}:{toDate:yyyy-MM-dd}:{page}:{pageSize}";
        return await _cache.GetOrCreateAsync(
            cacheKey,
            HistoryCacheTtl,
            async ct =>
            {
                var coverage = await _store.GetEconomicHistoryCoverageAsync(normalizedCode, fromDate, toDate, ct);
                var toleranceDays = descriptor.Frequency == Domain.Assets.DataGranularity.Monthly ? 35 : 5;
                var effectiveEnd = toDate < DateOnly.FromDateTime(DateTime.UtcNow) ? toDate : DateOnly.FromDateTime(DateTime.UtcNow);
                var rangeIsCovered =
                    coverage.Count > 0 &&
                    coverage.MinDate.HasValue &&
                    coverage.MaxDate.HasValue &&
                    coverage.MinDate.Value <= fromDate.AddDays(toleranceDays) &&
                    coverage.MaxDate.Value >= effectiveEnd.AddDays(-toleranceDays);

                if (!rangeIsCovered)
                {
                    var provider = _providers.First(p => p.SupportedSeries.Any(s => s.IndicatorCode == normalizedCode));
                    try
                    {
                        var fetched = await provider.FetchObservationsAsync(normalizedCode, fromDate, toDate, ct);
                        if (fetched.Count > 0)
                        {
                            await _store.UpsertEconomicObservationsAsync(fetched, ct);
                        }
                    }
                    catch (OperationCanceledException) when (ct.IsCancellationRequested)
                    {
                        throw;
                    }
                    catch (Exception)
                    {
                        _logger.LogWarning("Historical economic backfill failed for {IndicatorCode}.", normalizedCode);
                    }
                }

                var (items, totalCount) = await _store.GetEconomicHistoryPageAsync(normalizedCode, fromDate, toDate, page, pageSize, ct);

                var points = items
                    .Select(i => new EconomicPointDto(i.ReferenceDate, i.Value))
                    .ToArray();

                return new EconomicIndicatorsPage(
                    descriptor.IndicatorCode,
                    descriptor.NamePtBr,
                    descriptor.NameEnUs,
                    descriptor.Unit,
                    descriptor.Frequency.ToString().ToLowerInvariant(),
                    descriptor.Provider,
                    descriptor.Attribution,
                    page,
                    pageSize,
                    totalCount,
                    points);
            },
            cancellationToken);
    }
}
