using System.Collections.Concurrent;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;

namespace Aurora.Infrastructure.Caching;

public sealed class RedisFinancialCache : IFinancialCache
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly IConnectionMultiplexer? _redis;
    private readonly IFinancialTelemetry _telemetry;
    private readonly ILogger<RedisFinancialCache> _logger;
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _singleFlightLocks = new(StringComparer.Ordinal);

    public RedisFinancialCache(
        IFinancialTelemetry telemetry,
        ILogger<RedisFinancialCache> logger,
        IConnectionMultiplexer? redis = null)
    {
        _redis = redis;
        _telemetry = telemetry;
        _logger = logger;
    }

    public async Task<T> GetOrCreateAsync<T>(
        string key,
        TimeSpan ttl,
        Func<CancellationToken, Task<T>> factory,
        CancellationToken cancellationToken)
        where T : class
    {
        var keyNamespace = ExtractNamespace(key);
        var cached = await TryReadFromRedisAsync<T>(key, keyNamespace);
        if (cached is not null)
        {
            _telemetry.RecordCacheHit(keyNamespace);
            return cached;
        }

        var gate = _singleFlightLocks.GetOrAdd(key, static _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(cancellationToken);
        try
        {
            cached = await TryReadFromRedisAsync<T>(key, keyNamespace);
            if (cached is not null)
            {
                _telemetry.RecordCacheHit(keyNamespace);
                return cached;
            }

            _telemetry.RecordCacheMiss(keyNamespace);
            var computed = await factory(cancellationToken);
            await TryWriteToRedisAsync(key, keyNamespace, computed, ttl);
            return computed;
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task RemoveAsync(string key, CancellationToken cancellationToken)
    {
        if (_redis is null || !_redis.IsConnected)
        {
            return;
        }

        try
        {
            var db = _redis.GetDatabase();
            await db.KeyDeleteAsync(key);
        }
        catch (Exception)
        {
            _telemetry.RecordCacheError(ExtractNamespace(key));
            _logger.LogWarning("Redis key eviction failed; continuing without interrupting request.");
        }
    }

    private async Task<T?> TryReadFromRedisAsync<T>(string key, string keyNamespace)
        where T : class
    {
        if (_redis is null || !_redis.IsConnected)
        {
            return null;
        }

        try
        {
            var db = _redis.GetDatabase();
            var value = await db.StringGetAsync(key);
            if (value.IsNullOrEmpty)
            {
                return null;
            }

            return JsonSerializer.Deserialize<T>((string)value!, JsonOptions);
        }
        catch (Exception)
        {
            _telemetry.RecordCacheError(keyNamespace);
            _logger.LogWarning("Redis read degraded for namespace {Namespace}; falling back to durable store.", keyNamespace);
            return null;
        }
    }

    private async Task TryWriteToRedisAsync<T>(string key, string keyNamespace, T payload, TimeSpan ttl)
        where T : class
    {
        if (_redis is null || !_redis.IsConnected)
        {
            return;
        }

        try
        {
            var serialized = JsonSerializer.Serialize(payload, JsonOptions);
            var db = _redis.GetDatabase();
            await db.StringSetAsync(key, serialized, ttl);
        }
        catch (Exception)
        {
            _telemetry.RecordCacheError(keyNamespace);
            _logger.LogWarning("Redis write degraded for namespace {Namespace}; durable PostgreSQL remains authoritative.", keyNamespace);
        }
    }

    private static string ExtractNamespace(string key)
    {
        // Labels/logs must never contain symbols, dates or arbitrary fragments of request keys.
        // Return literals only: this also bounds telemetry cardinality on public endpoints.
        return key switch
        {
            _ when key.StartsWith("aurora:v1:fx:latest:", StringComparison.Ordinal) => "aurora:v1:fx:latest",
            _ when key.StartsWith("aurora:v1:fx:history:", StringComparison.Ordinal) => "aurora:v1:fx:history",
            _ when key.StartsWith("aurora:v1:econ:history:", StringComparison.Ordinal) => "aurora:v1:econ:history",
            _ when key.StartsWith("markets:", StringComparison.Ordinal) => "markets",
            _ when key.StartsWith("commodities:", StringComparison.Ordinal) => "commodities",
            _ when key.StartsWith("calendar:", StringComparison.Ordinal) => "calendar",
            _ when key.StartsWith("cvm:", StringComparison.Ordinal) => "cvm",
            _ when key.StartsWith("sec-edgar:", StringComparison.Ordinal) => "sec-edgar",
            _ when key.StartsWith("wb-pink-sheet:", StringComparison.Ordinal) => "wb-pink-sheet",
            _ => "aurora:v1:default",
        };
    }
}
