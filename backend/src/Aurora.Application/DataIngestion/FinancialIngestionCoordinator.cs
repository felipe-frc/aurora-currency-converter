using System.Diagnostics;
using Aurora.Application.Abstractions;
using Aurora.Application.Observatory;
using Aurora.Domain.ValueObjects;
using Microsoft.Extensions.Logging;

namespace Aurora.Application.DataIngestion;

public sealed class FinancialIngestionCoordinator
{
    private static readonly CurrencyCode[] AnchorBases = [new("EUR"), new("USD"), new("BRL")];

    private readonly ObservatoryIngestionService? _observatory;
    private readonly IFinancialDataStore _store;
    private readonly IPlatformDataStore _platformStore;
    private readonly IReadOnlyList<IExchangeRateProvider> _fxProviders;
    private readonly IReadOnlyList<IEconomicIndicatorProvider> _economicProviders;
    private readonly IReadOnlyList<IMarketAssetProvider> _marketProviders;
    private readonly IFinancialTelemetry _telemetry;
    private readonly ILogger<FinancialIngestionCoordinator> _logger;

    public FinancialIngestionCoordinator(
        IFinancialDataStore store,
        IPlatformDataStore platformStore,
        IEnumerable<IExchangeRateProvider> fxProviders,
        IEnumerable<IEconomicIndicatorProvider> economicProviders,
        IEnumerable<IMarketAssetProvider> marketProviders,
        IFinancialTelemetry telemetry,
        ILogger<FinancialIngestionCoordinator> logger,
        ObservatoryIngestionService? observatory = null)
    {
        _observatory = observatory;
        _store = store;
        _platformStore = platformStore;
        _fxProviders = fxProviders.OrderBy(p => p.Priority).ToArray();
        _economicProviders = economicProviders.ToArray();
        _marketProviders = marketProviders.ToArray();
        _telemetry = telemetry;
        _logger = logger;
    }

    public async Task<int> RunCycleAsync(CancellationToken cancellationToken)
    {
        var totalUpserted = _observatory is null ? 0 : await _observatory.RunCycleAsync(cancellationToken);

        foreach (var provider in _fxProviders)
        {
            var jobKey = $"fx-latest:{provider.ProviderSlug}";
            var sw = Stopwatch.StartNew();
            try
            {
                var executed = await _store.TryExecuteWithIngestionLeaseAsync(
                    jobKey,
                    provider.ProviderSlug,
                    async ct =>
                    {
                        var upserted = 0;
                        foreach (var baseCurrency in AnchorBases)
                        {
                            var targets = Iso4217Catalog.Featured
                                .Select(c => c.Code)
                                .Where(c => c != baseCurrency && provider.SupportsPair(new CurrencyPair(baseCurrency, c)))
                                .ToArray();

                            if (targets.Length == 0)
                            {
                                continue;
                            }

                            var rates = await provider.FetchLatestRatesAsync(baseCurrency, targets, ct);
                            if (rates.Count > 0)
                            {
                                upserted += await _store.UpsertExchangeRatesAsync(rates, ct);
                            }
                        }

                        totalUpserted += upserted;
                        return upserted;
                    },
                    cancellationToken);

                sw.Stop();
                _telemetry.RecordIngestionRun(jobKey, executed ? "succeeded" : "skipped_locked", totalUpserted, sw.Elapsed.TotalMilliseconds);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception)
            {
                sw.Stop();
                _telemetry.RecordIngestionRun(jobKey, "failed", 0, sw.Elapsed.TotalMilliseconds);
                _logger.LogWarning("FX ingestion job {JobKey} encountered a transient provider error.", jobKey);
            }
        }

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var from = today.AddDays(-90);

        foreach (var econProvider in _economicProviders)
        {
            var jobKey = $"econ-latest:{econProvider.ProviderSlug}";
            var sw = Stopwatch.StartNew();
            try
            {
                var executed = await _store.TryExecuteWithIngestionLeaseAsync(
                    jobKey,
                    econProvider.ProviderSlug,
                    async ct =>
                    {
                        var upserted = 0;
                        foreach (var series in econProvider.SupportedSeries)
                        {
                            try
                            {
                                var points = await econProvider.FetchObservationsAsync(series.IndicatorCode, from, today, ct);
                                if (points.Count > 0)
                                {
                                    upserted += await _store.UpsertEconomicObservationsAsync(points, ct);
                                }
                            }
                            catch (OperationCanceledException) when (ct.IsCancellationRequested)
                            {
                                throw;
                            }
                            catch (Exception)
                            {
                                _logger.LogWarning(
                                    "Series {IndicatorCode} failed during scheduled economic ingestion for {Provider}.",
                                    series.IndicatorCode,
                                    econProvider.ProviderSlug);
                            }
                        }

                        totalUpserted += upserted;
                        return upserted;
                    },
                    cancellationToken);

                sw.Stop();
                _telemetry.RecordIngestionRun(jobKey, executed ? "succeeded" : "skipped_locked", totalUpserted, sw.Elapsed.TotalMilliseconds);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception)
            {
                sw.Stop();
                _telemetry.RecordIngestionRun(jobKey, "failed", 0, sw.Elapsed.TotalMilliseconds);
                _logger.LogWarning("Economic ingestion job {JobKey} encountered a transient provider error.", jobKey);
            }
        }

        foreach (var marketProvider in _marketProviders.Where(p => p.IsEnabled && p.GovernanceInfo.AllowsPublicDisplay && p.GovernanceInfo.AllowsRedistribution))
        {
            var jobKey = $"markets-latest:{marketProvider.ProviderSlug}";
            var sw = Stopwatch.StartNew();
            try
            {
                var executed = await _store.TryExecuteWithIngestionLeaseAsync(
                    jobKey,
                    marketProvider.ProviderSlug,
                    async ct =>
                    {
                        var quotes = await marketProvider.FetchQuotesAsync(null, ct);
                        var upserted = quotes.Count > 0
                            ? await _platformStore.UpsertMarketSnapshotsAsync(quotes, ct)
                            : 0;
                        totalUpserted += upserted;
                        return upserted;
                    },
                    cancellationToken);

                sw.Stop();
                _telemetry.RecordIngestionRun(jobKey, executed ? "succeeded" : "skipped_locked", totalUpserted, sw.Elapsed.TotalMilliseconds);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception)
            {
                sw.Stop();
                _telemetry.RecordIngestionRun(jobKey, "failed", 0, sw.Elapsed.TotalMilliseconds);
                _logger.LogWarning("Market ingestion job {JobKey} encountered a transient provider error.", jobKey);
            }
        }

        return totalUpserted;
    }
}
