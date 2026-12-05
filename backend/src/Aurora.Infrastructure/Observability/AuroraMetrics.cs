using System.Diagnostics.Metrics;
using Aurora.Application.Abstractions;

namespace Aurora.Infrastructure.Observability;

public sealed class AuroraMetrics : IFinancialTelemetry, IDisposable
{
    public const string MeterName = "Aurora.FinancialPlatform";

    private readonly Meter _meter = new(MeterName, "3.0.0-beta.1");
    private readonly Counter<long> _cacheHits;
    private readonly Counter<long> _cacheMisses;
    private readonly Counter<long> _cacheErrors;
    private readonly Counter<long> _providerCalls;
    private readonly Histogram<double> _providerDurationMs;
    private readonly Counter<long> _ingestionRuns;
    private readonly Histogram<double> _ingestionDurationMs;
    private readonly Counter<long> _rateLimitRejections;
    private readonly Counter<long> _fallbacksUsed;
    private readonly ProviderHealthTracker? _healthTracker;

    public AuroraMetrics(ProviderHealthTracker? healthTracker = null)
    {
        _healthTracker = healthTracker;
        _cacheHits = _meter.CreateCounter<long>("aurora.cache.hits");
        _cacheMisses = _meter.CreateCounter<long>("aurora.cache.misses");
        _cacheErrors = _meter.CreateCounter<long>("aurora.cache.errors");
        _providerCalls = _meter.CreateCounter<long>("aurora.provider.calls");
        _providerDurationMs = _meter.CreateHistogram<double>("aurora.provider.duration", "ms");
        _ingestionRuns = _meter.CreateCounter<long>("aurora.ingestion.runs");
        _ingestionDurationMs = _meter.CreateHistogram<double>("aurora.ingestion.duration", "ms");
        _rateLimitRejections = _meter.CreateCounter<long>("aurora.ratelimit.rejected");
        _fallbacksUsed = _meter.CreateCounter<long>("aurora.fallback.used");
    }

    public void RecordCacheHit(string keyNamespace) =>
        _cacheHits.Add(1, new KeyValuePair<string, object?>("namespace", keyNamespace));

    public void RecordCacheMiss(string keyNamespace) =>
        _cacheMisses.Add(1, new KeyValuePair<string, object?>("namespace", keyNamespace));

    public void RecordCacheError(string keyNamespace) =>
        _cacheErrors.Add(1, new KeyValuePair<string, object?>("namespace", keyNamespace));

    public void RecordProviderCall(string provider, string status, double durationMs)
    {
        _healthTracker?.RecordCall(provider, status);
        _providerCalls.Add(
            1,
            new KeyValuePair<string, object?>("provider", provider),
            new KeyValuePair<string, object?>("status", status));
        _providerDurationMs.Record(
            durationMs,
            new KeyValuePair<string, object?>("provider", provider),
            new KeyValuePair<string, object?>("status", status));
    }

    public void RecordIngestionRun(string jobKey, string status, int recordsUpserted, double durationMs)
    {
        _ingestionRuns.Add(
            1,
            new KeyValuePair<string, object?>("job", jobKey),
            new KeyValuePair<string, object?>("status", status));
        _ingestionDurationMs.Record(
            durationMs,
            new KeyValuePair<string, object?>("job", jobKey),
            new KeyValuePair<string, object?>("status", status));
    }

    public void RecordRateLimitRejection(string scope) =>
        _rateLimitRejections.Add(1, new KeyValuePair<string, object?>("scope", scope));

    public void RecordFallbackUsed(string domain, string reason) =>
        _fallbacksUsed.Add(
            1,
            new KeyValuePair<string, object?>("domain", domain),
            new KeyValuePair<string, object?>("reason", reason));

    public void Dispose() => _meter.Dispose();
}
