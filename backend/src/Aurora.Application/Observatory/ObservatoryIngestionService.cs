using Aurora.Application.Abstractions;
using Microsoft.Extensions.Logging;
using Aurora.Domain.ValueObjects;

namespace Aurora.Application.Observatory;

public sealed class ObservatoryIngestionService(IFinancialDataStore store, IFinancialCache cache,
    IEnumerable<IGlobalEconomicProvider> providers, IReferenceExchangeRateProvider fx,
    IFinancialTelemetry telemetry, ILogger<ObservatoryIngestionService> logger)
{
    public async Task<int> RunCycleAsync(CancellationToken ct)
    {
        var total = 0;
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        foreach (var definition in ObservatoryCatalog.Indicators)
        {
            var known = await store.GetLatestEconomicIndicatorsAsync(definition.Prefix, null, ct);
            if (known.Count > 0 && known.Max(r => r.IngestedAtUtc) > DateTimeOffset.UtcNow.AddHours(-24)) continue;
            var provider = providers.FirstOrDefault(p => p.ProviderSlug == definition.ProviderSlug);
            if (provider is null) continue;
            try
            {
                await store.TryExecuteWithIngestionLeaseAsync($"observatory:{definition.Id}", provider.ProviderSlug, async token =>
                {
                    var rows = await provider.FetchGlobalObservationsAsync(definition, today.AddYears(-12), today, token);
                    if (rows.Count == 0) return 0;
                    var count = await store.UpsertEconomicObservationsAsync(rows.ToArray(), token);
                    await cache.RemoveAsync(ObservatoryService.SnapshotKey(definition.Id), token);
                    total += count;
                    return count;
                }, ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
            catch (Exception)
            {
                telemetry.RecordIngestionRun($"observatory:{definition.Id}", "failed", 0, 0);
                logger.LogWarning("Observatory batch {Indicator} failed; persisted observations remain available.", definition.Id);
            }
        }
        var (knownFx, _) = await store.GetHistoricalRatesPageAsync(new CurrencyPair(new("USD"), new("EUR")), today.AddDays(-10), today, 1, 50, ObservatoryCatalog.FxProvider, ct);
        if (knownFx.Any(r => r.Provider == ObservatoryCatalog.FxProvider && r.IngestedAtUtc > DateTimeOffset.UtcNow.AddHours(-24))) return total;
        try
        {
            await store.TryExecuteWithIngestionLeaseAsync("observatory:fx", "frankfurter-ecb", async token =>
            {
                // This is one bulk history request and one latest request, not one per visitor/currency.
                // Persisted synchronization timestamps enforce a daily refresh across replicas.
                var historical = await fx.FetchGlobalReferenceRatesAsync(today.AddYears(-3), token);
                var latest = await fx.FetchGlobalReferenceRatesAsync(null, token);
                var count = await store.UpsertExchangeRatesAsync(historical.Concat(latest).ToArray(), token);
                total += count;
                var refreshedCurrencies = latest.Select(r => r.Pair.Quote.Value).ToHashSet(StringComparer.Ordinal);
                foreach (var country in ObservatoryCatalog.Countries.Where(c => c.Currencies.Any(refreshedCurrencies.Contains)))
                    await cache.RemoveAsync(ObservatoryService.CountryKey(country.Iso3, "markets"), token);
                return count;
            }, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception) { logger.LogWarning("Observatory ECB reference-rate batch unavailable; persisted rates retained."); }
        return total;
    }
}
