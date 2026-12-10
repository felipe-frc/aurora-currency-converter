using System.Data;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Aurora.Infrastructure.Persistence;

public sealed class EfFinancialDataStore : IFinancialDataStore
{
    private readonly AuroraDbContext _db;

    public EfFinancialDataStore(AuroraDbContext db)
    {
        _db = db;
    }

    public async Task<IReadOnlyList<CurrencyMetadata>> GetActiveCurrenciesAsync(CancellationToken cancellationToken)
    {
        var rows = await _db.Currencies
            .AsNoTracking()
            .Where(c => c.IsActive && c.IsFeatured)
            .OrderBy(c => c.Code)
            .ToListAsync(cancellationToken);

        if (rows.Count == 0)
        {
            return Iso4217Catalog.Featured.ToArray();
        }

        return rows
            .Select(c => new CurrencyMetadata(
                new CurrencyCode(c.Code),
                c.NumericCode,
                c.MinorUnits,
                c.NamePtBr,
                c.NameEnUs,
                c.IsFeatured))
            .ToArray();
    }

    public async Task<IReadOnlyList<ExchangeRate>> GetLatestRatesForBaseAsync(
        CurrencyCode baseCurrency,
        IReadOnlyCollection<CurrencyCode>? quoteCurrencies,
        CancellationToken cancellationToken)
    {
        var baseCode = baseCurrency.Value;
        var query = _db.ExchangeRates
            .AsNoTracking()
            .Where(r => r.BaseCurrency == baseCode);

        if (quoteCurrencies is { Count: > 0 })
        {
            var targets = quoteCurrencies.Select(q => q.Value).ToArray();
            query = query.Where(r => targets.Contains(r.QuoteCurrency));
        }

        // Fetch recent entries and retain the latest observation per (Provider, QuoteCurrency)
        // so single-provider basket selection never loses a complete provider snapshot.
        var candidates = await query
            .OrderByDescending(r => r.ReferenceTimestamp)
            .ThenByDescending(r => r.IngestedAtUtc)
            .Take(400)
            .ToListAsync(cancellationToken);

        return candidates
            .GroupBy(r => (r.Provider, r.QuoteCurrency))
            .Select(g => MapExchangeRate(g.First()))
            .ToArray();
    }

    public async Task<ExchangeRate?> GetLatestPairRateAsync(
        CurrencyPair pair,
        CancellationToken cancellationToken)
    {
        var entity = await _db.ExchangeRates
            .AsNoTracking()
            .Where(r => r.BaseCurrency == pair.Base.Value && r.QuoteCurrency == pair.Quote.Value)
            .OrderByDescending(r => r.ReferenceTimestamp)
            .ThenByDescending(r => r.IngestedAtUtc)
            .FirstOrDefaultAsync(cancellationToken);

        return entity is null ? null : MapExchangeRate(entity);
    }

    public async Task<(IReadOnlyList<ExchangeRate> Items, int TotalCount)> GetHistoricalRatesPageAsync(
        CurrencyPair pair,
        DateOnly fromDate,
        DateOnly toDate,
        int page,
        int pageSize,
        string? preferredProvider,
        CancellationToken cancellationToken)
    {
        var fromUtc = new DateTimeOffset(fromDate.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var toUtc = new DateTimeOffset(toDate.ToDateTime(TimeOnly.MaxValue), TimeSpan.Zero);

        var selectedProvider = await ResolveSingleHistoricalProviderAsync(
            pair, fromUtc, toUtc, preferredProvider, cancellationToken);

        if (selectedProvider is null)
        {
            return ([], 0);
        }

        var baseQuery = _db.ExchangeRates
            .AsNoTracking()
            .Where(r =>
                r.BaseCurrency == pair.Base.Value &&
                r.QuoteCurrency == pair.Quote.Value &&
                r.Provider == selectedProvider &&
                r.ReferenceTimestamp >= fromUtc &&
                r.ReferenceTimestamp <= toUtc);

        var totalCount = await baseQuery.CountAsync(cancellationToken);
        if (totalCount == 0)
        {
            return ([], 0);
        }

        var items = await baseQuery
            .OrderBy(r => r.ReferenceTimestamp)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return (items.Select(MapExchangeRate).ToArray(), totalCount);
    }

    public async Task<(DateOnly? MinDate, DateOnly? MaxDate, int Count)> GetHistoricalRateCoverageAsync(
        CurrencyPair pair,
        DateOnly fromDate,
        DateOnly toDate,
        string? preferredProvider,
        CancellationToken cancellationToken)
    {
        var fromUtc = new DateTimeOffset(fromDate.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var toUtc = new DateTimeOffset(toDate.ToDateTime(TimeOnly.MaxValue), TimeSpan.Zero);

        var selectedProvider = await ResolveSingleHistoricalProviderAsync(
            pair, fromUtc, toUtc, preferredProvider, cancellationToken);

        if (selectedProvider is null)
        {
            return (null, null, 0);
        }

        var dates = await _db.ExchangeRates
            .AsNoTracking()
            .Where(r =>
                r.BaseCurrency == pair.Base.Value &&
                r.QuoteCurrency == pair.Quote.Value &&
                r.Provider == selectedProvider &&
                r.ReferenceTimestamp >= fromUtc &&
                r.ReferenceTimestamp <= toUtc)
            .Select(r => r.ReferenceTimestamp)
            .ToListAsync(cancellationToken);

        if (dates.Count == 0)
        {
            return (null, null, 0);
        }

        return (
            DateOnly.FromDateTime(dates.Min().UtcDateTime),
            DateOnly.FromDateTime(dates.Max().UtcDateTime),
            dates.Count);
    }

    private async Task<string?> ResolveSingleHistoricalProviderAsync(
        CurrencyPair pair,
        DateTimeOffset fromUtc,
        DateTimeOffset toUtc,
        string? preferredProvider,
        CancellationToken cancellationToken)
    {
        var providerCounts = await _db.ExchangeRates
            .AsNoTracking()
            .Where(r =>
                r.BaseCurrency == pair.Base.Value &&
                r.QuoteCurrency == pair.Quote.Value &&
                r.ReferenceTimestamp >= fromUtc &&
                r.ReferenceTimestamp <= toUtc)
            .GroupBy(r => r.Provider)
            .Select(g => new { Provider = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        if (providerCounts.Count == 0)
        {
            return null;
        }

        if (!string.IsNullOrWhiteSpace(preferredProvider) &&
            providerCounts.Any(p => string.Equals(p.Provider, preferredProvider, StringComparison.OrdinalIgnoreCase)))
        {
            return providerCounts
                .First(p => string.Equals(p.Provider, preferredProvider, StringComparison.OrdinalIgnoreCase))
                .Provider;
        }

        return providerCounts
            .OrderByDescending(p => p.Count)
            .ThenBy(p => p.Provider, StringComparer.Ordinal)
            .First()
            .Provider;
    }

    public async Task<int> UpsertExchangeRatesAsync(
        IReadOnlyCollection<ExchangeRate> rates,
        CancellationToken cancellationToken)
    {
        if (rates.Count == 0)
        {
            return 0;
        }

        var deduplicated = rates
            .Where(r => Iso4217Catalog.IsSupported(r.Pair.Base) && Iso4217Catalog.IsSupported(r.Pair.Quote))
            .GroupBy(r => (r.Pair.Base.Value, r.Pair.Quote.Value, r.ReferenceTimestamp, r.Provider))
            .Select(g => g.Last())
            .ToArray();

        if (deduplicated.Length == 0)
        {
            return 0;
        }

        var minRef = deduplicated.Min(r => r.ReferenceTimestamp);
        var maxRef = deduplicated.Max(r => r.ReferenceTimestamp);
        var bases = deduplicated.Select(r => r.Pair.Base.Value).Distinct().ToArray();
        var quotes = deduplicated.Select(r => r.Pair.Quote.Value).Distinct().ToArray();

        var existing = await _db.ExchangeRates
            .Where(e =>
                bases.Contains(e.BaseCurrency) &&
                quotes.Contains(e.QuoteCurrency) &&
                e.ReferenceTimestamp >= minRef &&
                e.ReferenceTimestamp <= maxRef)
            .ToListAsync(cancellationToken);

        var existingMap = existing.ToDictionary(
            e => (e.BaseCurrency, e.QuoteCurrency, e.ReferenceTimestamp, e.Provider));

        var upserted = 0;
        foreach (var rate in deduplicated)
        {
            var key = (rate.Pair.Base.Value, rate.Pair.Quote.Value, rate.ReferenceTimestamp, rate.Provider);
            if (existingMap.TryGetValue(key, out var tracked))
            {
                tracked.Rate = rate.Rate;
                tracked.IngestedAtUtc = rate.IngestedAtUtc;
                tracked.Granularity = rate.Granularity.ToString();
            }
            else
            {
                _db.ExchangeRates.Add(new ExchangeRateEntity
                {
                    BaseCurrency = rate.Pair.Base.Value,
                    QuoteCurrency = rate.Pair.Quote.Value,
                    Rate = rate.Rate,
                    ReferenceTimestamp = rate.ReferenceTimestamp,
                    IngestedAtUtc = rate.IngestedAtUtc,
                    Granularity = rate.Granularity.ToString(),
                    Provider = rate.Provider,
                });
            }

            upserted++;
        }

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            _db.ChangeTracker.Clear();
            throw;
        }

        return upserted;
    }

    public Task<IReadOnlyList<EconomicIndicatorObservation>> GetLatestEconomicIndicatorsAsync(CancellationToken cancellationToken) =>
        ReadLatestEconomicAsync(_db.EconomicIndicators.Where(e => !e.IndicatorCode.StartsWith("OBS_")), cancellationToken);

    public Task<IReadOnlyList<EconomicIndicatorObservation>> GetLatestEconomicIndicatorsAsync(
        string prefix, string? countryCode, CancellationToken cancellationToken) =>
        ReadLatestEconomicAsync(_db.EconomicIndicators.Where(e => e.IndicatorCode.StartsWith(prefix)
            && (countryCode == null || e.CountryCode == countryCode)), cancellationToken);

    private static async Task<IReadOnlyList<EconomicIndicatorObservation>> ReadLatestEconomicAsync(
        IQueryable<EconomicIndicatorEntity> query, CancellationToken cancellationToken)
    {
        // One server-side grouped query, rather than one round trip per global series.
        var rows = await query.AsNoTracking().GroupBy(e => e.IndicatorCode)
            .Select(g => g.OrderByDescending(e => e.ReferenceDate).ThenByDescending(e => e.IngestedAtUtc).First())
            .ToListAsync(cancellationToken);
        return rows.OrderBy(e => e.IndicatorCode).Select(MapEconomicObservation).ToArray();
    }

    public async Task<(IReadOnlyList<EconomicIndicatorObservation> Items, int TotalCount)> GetEconomicHistoryPageAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        int page,
        int pageSize,
        CancellationToken cancellationToken)
    {
        var baseQuery = _db.EconomicIndicators
            .AsNoTracking()
            .Where(e =>
                e.IndicatorCode == indicatorCode &&
                e.ReferenceDate >= fromDate &&
                e.ReferenceDate <= toDate);

        var totalCount = await baseQuery.CountAsync(cancellationToken);
        if (totalCount == 0)
        {
            return ([], 0);
        }

        var items = await baseQuery
            .OrderBy(e => e.ReferenceDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return (items.Select(MapEconomicObservation).ToArray(), totalCount);
    }

    public async Task<(DateOnly? MinDate, DateOnly? MaxDate, int Count)> GetEconomicHistoryCoverageAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var dates = await _db.EconomicIndicators
            .AsNoTracking()
            .Where(e =>
                e.IndicatorCode == indicatorCode &&
                e.ReferenceDate >= fromDate &&
                e.ReferenceDate <= toDate)
            .Select(e => e.ReferenceDate)
            .ToListAsync(cancellationToken);

        if (dates.Count == 0)
        {
            return (null, null, 0);
        }

        return (dates.Min(), dates.Max(), dates.Count);
    }

    public async Task<int> UpsertEconomicObservationsAsync(
        IReadOnlyCollection<EconomicIndicatorObservation> observations,
        CancellationToken cancellationToken)
    {
        if (observations.Count == 0)
        {
            return 0;
        }

        var deduplicated = observations
            .GroupBy(o => (o.IndicatorCode, o.ReferenceDate, o.Provider))
            .Select(g => g.Last())
            .ToArray();

        var minDate = deduplicated.Min(o => o.ReferenceDate);
        var maxDate = deduplicated.Max(o => o.ReferenceDate);
        var codes = deduplicated.Select(o => o.IndicatorCode).Distinct().ToArray();

        var existing = await _db.EconomicIndicators
            .Where(e =>
                codes.Contains(e.IndicatorCode) &&
                e.ReferenceDate >= minDate &&
                e.ReferenceDate <= maxDate)
            .ToListAsync(cancellationToken);

        var existingMap = existing.ToDictionary(e => (e.IndicatorCode, e.ReferenceDate, e.Provider));

        var upserted = 0;
        foreach (var obs in deduplicated)
        {
            var key = (obs.IndicatorCode, obs.ReferenceDate, obs.Provider);
            if (existingMap.TryGetValue(key, out var tracked))
            {
                tracked.ObservationStatus = obs.ObservationStatus;
                tracked.Value = obs.Value;
                tracked.Unit = obs.Unit;
                tracked.NamePtBr = obs.NamePtBr;
                tracked.NameEnUs = obs.NameEnUs;
                tracked.Frequency = obs.Frequency.ToString();
                tracked.Attribution = obs.Attribution;
                tracked.IngestedAtUtc = obs.IngestedAtUtc;
            }
            else
            {
                _db.EconomicIndicators.Add(new EconomicIndicatorEntity
                {
                    ObservationStatus = obs.ObservationStatus,
                    IndicatorCode = obs.IndicatorCode,
                    SourceSeriesCode = obs.SourceSeriesCode,
                    CountryCode = obs.CountryCode,
                    NamePtBr = obs.NamePtBr,
                    NameEnUs = obs.NameEnUs,
                    Unit = obs.Unit,
                    Frequency = obs.Frequency.ToString(),
                    TimeZoneId = obs.TimeZoneId,
                    Value = obs.Value,
                    ReferenceDate = obs.ReferenceDate,
                    IngestedAtUtc = obs.IngestedAtUtc,
                    Provider = obs.Provider,
                    Attribution = obs.Attribution,
                });
            }

            upserted++;
        }

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            _db.ChangeTracker.Clear();
            throw;
        }

        return upserted;
    }

    public async Task<bool> TryExecuteWithIngestionLeaseAsync(
        string jobKey,
        string providerSlug,
        Func<CancellationToken, Task<int>> ingestionWork,
        CancellationToken cancellationToken)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);

        var lockAcquired = await _db.Database
            .SqlQueryRaw<bool>("SELECT pg_try_advisory_xact_lock(hashtext({0})) AS \"Value\"", jobKey)
            .SingleAsync(cancellationToken);

        if (!lockAcquired)
        {
            await tx.RollbackAsync(cancellationToken);
            return false;
        }

        // Prevent staggered replicas from executing the same ingestion job back-to-back
        // immediately after the advisory lock is released by another instance.
        var recentCutoff = DateTimeOffset.UtcNow.AddMinutes(-2);
        var recentlySucceeded = await _db.IngestionRuns
            .AsNoTracking()
            .AnyAsync(
                r => r.JobKey == jobKey &&
                     r.Status == "Succeeded" &&
                     r.CompletedAtUtc != null &&
                     r.CompletedAtUtc >= recentCutoff,
                cancellationToken);

        if (recentlySucceeded)
        {
            await tx.RollbackAsync(cancellationToken);
            return false;
        }

        var run = new IngestionRunEntity
        {
            Id = Guid.NewGuid(),
            JobKey = jobKey,
            ProviderSlug = providerSlug,
            StartedAtUtc = DateTimeOffset.UtcNow,
            Status = "Running",
        };
        _db.IngestionRuns.Add(run);
        await _db.SaveChangesAsync(cancellationToken);

        try
        {
            var count = await ingestionWork(cancellationToken);
            run.Status = "Succeeded";
            run.RecordsUpserted = count;
            run.CompletedAtUtc = DateTimeOffset.UtcNow;
            await _db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            return true;
        }
        catch (Exception ex)
        {
            run.Status = "Failed";
            run.ErrorCode = ex is ExternalProviderException pex ? pex.ErrorCode.ToString() : "UnhandledError";
            run.CompletedAtUtc = DateTimeOffset.UtcNow;
            await _db.SaveChangesAsync(CancellationToken.None);
            await tx.CommitAsync(CancellationToken.None);
            throw;
        }
    }

    private static ExchangeRate MapExchangeRate(ExchangeRateEntity entity)
    {
        var granularity = Enum.TryParse<DataGranularity>(entity.Granularity, true, out var parsed)
            ? parsed
            : DataGranularity.Daily;

        return new ExchangeRate(
            new CurrencyPair(new CurrencyCode(entity.BaseCurrency), new CurrencyCode(entity.QuoteCurrency)),
            entity.Rate,
            entity.ReferenceTimestamp,
            entity.IngestedAtUtc,
            entity.Provider,
            granularity,
            ValidityState.Valid);
    }

    private static EconomicIndicatorObservation MapEconomicObservation(EconomicIndicatorEntity entity)
    {
        var frequency = Enum.TryParse<DataGranularity>(entity.Frequency, true, out var parsed)
            ? parsed
            : DataGranularity.Daily;

        return new EconomicIndicatorObservation(
            entity.IndicatorCode,
            entity.SourceSeriesCode,
            entity.CountryCode,
            entity.NamePtBr,
            entity.NameEnUs,
            entity.Unit,
            frequency,
            entity.TimeZoneId,
            entity.Value,
            entity.ReferenceDate,
            entity.IngestedAtUtc,
            entity.Provider,
            entity.Attribution) { ObservationStatus = entity.ObservationStatus };
    }
}
