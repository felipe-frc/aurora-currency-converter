using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

public sealed partial class CoinMetricsCryptoProvider : IMarketAssetProvider
{
    public const string ProviderName = "Coin Metrics";
    public const string AttributionText = "Data provided by Coin Metrics Community API (CC BY-NC 4.0 — https://docs.coinmetrics.io/)";
    private const int MaxPages = 10;
    private const int QuotesLookbackDays = 5;
    private const int MaxHistoryDays = 366;

    private sealed record CryptoAssetSpec(
        string Symbol,
        string CoinMetricsId,
        string DisplayName,
        bool SupportsCommunityMarketCap);

    // Verified against https://community-api.coinmetrics.io/v4/catalog/assets (2026-12-03).
    // SOL and AVAX do not expose CapMrktCurUSD on the Community tier (requesting it returns HTTP 403).
    private static readonly CryptoAssetSpec[] SupportedAssets =
    [
        new("BTC", "btc", "Bitcoin", true),
        new("ETH", "eth", "Ethereum", true),
        new("BNB", "bnb", "BNB", true),
        new("SOL", "sol", "Solana", false),
        new("XRP", "xrp", "XRP", true),
        new("ADA", "ada", "Cardano", true),
        new("DOGE", "doge", "Dogecoin", true),
        new("USDC", "usdc", "USD Coin", true),
        new("AVAX", "avax", "Avalanche", false),
        new("DOT", "dot", "Polkadot", true),
        new("LINK", "link", "Chainlink", true),
    ];

    private static readonly IReadOnlyDictionary<string, CryptoAssetSpec> BySymbol =
        SupportedAssets.ToDictionary(a => a.Symbol, StringComparer.OrdinalIgnoreCase);

    private static readonly IReadOnlyDictionary<string, CryptoAssetSpec> ByCoinMetricsId =
        SupportedAssets.ToDictionary(a => a.CoinMetricsId, StringComparer.OrdinalIgnoreCase);

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public CoinMetricsCryptoProvider(
        HttpClient httpClient,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "coinmetrics";
    public string MarketCategory => "crypto";
    public bool IsEnabled => true;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "Coin Metrics Community API",
        MarketCategory,
        ProviderOperationalState.Active,
        RequiresApiKey: false,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "CC BY-NC 4.0 (Coin Metrics Community Data — uso público, educacional e não comercial autorizado com atribuição obrigatória; uso comercial requer licença Coin Metrics Pro)",
        AttributionText: AttributionText,
        DocumentationUrl: "https://docs.coinmetrics.io/",
        RateLimitSummary: "Community API sem chave: até 10 req/6s por IP; consultas em lote com cache Redis (60 min diário / 6h histórico) e persistência PostgreSQL",
        UnavailabilityReason: null,
        ConfigurationState: ProviderConfigurationState.Enabled,
        HealthStatus: ProviderHealthStatus.NotYetValidated,
        KnownLimitation: "Frequência diária (1d UTC, PriceUSD). Volume utiliza Reported Spot Volume (volume_reported_spot_usd_1d); CapMrktCurUSD indisponível na camada Community para SOL e AVAX (e eventualmente sem observação recente para BNB/DOT).");

    public async Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols,
        CancellationToken cancellationToken)
    {
        EnsureAuthorizedBaseAddress(_httpClient.BaseAddress);

        var requestedSpecs = ResolveRequestedSpecs(symbols);
        if (requestedSpecs.Length == 0)
        {
            return [];
        }

        var utcToday = DateOnly.FromDateTime(DateTime.UtcNow);
        var startDate = utcToday.AddDays(-QuotesLookbackDays);

        // Batch 1: PriceUSD + Reported Spot Volume across all verified assets.
        var allAssetIds = string.Join(',', requestedSpecs.Select(a => a.CoinMetricsId));
        var priceAndVolumeRows = await FetchMetricPagesAsync(
            allAssetIds,
            "PriceUSD,volume_reported_spot_usd_1d",
            startDate,
            endDate: null,
            pageSize: 200,
            cancellationToken);

        // Batch 2: CapMrktCurUSD strictly for assets enabled for it on Community tier (never SOL/AVAX).
        var capAssetIds = string.Join(',', requestedSpecs.Where(a => a.SupportsCommunityMarketCap).Select(a => a.CoinMetricsId));
        var capByAssetDate = new Dictionary<(string AssetId, DateOnly Date), decimal>();
        if (!string.IsNullOrEmpty(capAssetIds))
        {
            try
            {
                var capRows = await FetchMetricPagesAsync(
                    capAssetIds,
                    "CapMrktCurUSD",
                    startDate,
                    endDate: null,
                    pageSize: 200,
                    cancellationToken);

                foreach (var row in capRows)
                {
                    if (row.MarketCap is > 0m)
                    {
                        capByAssetDate[(row.AssetId, row.Date)] = row.MarketCap.Value;
                    }
                }
            }
            catch (ExternalProviderException)
            {
                // Market cap is optional per asset; preserve PriceUSD + Spot Volume if this secondary batch degrades.
            }
        }

        var ingestedAt = DateTimeOffset.UtcNow;
        var grouped = priceAndVolumeRows
            .Where(r => r.PriceUsd is > 0m)
            .GroupBy(r => r.AssetId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g => g
                    .GroupBy(x => x.Date)
                    .Select(dg => dg.Last())
                    .OrderBy(x => x.Date)
                    .ToArray(),
                StringComparer.OrdinalIgnoreCase);

        var results = new List<MarketAssetSnapshot>(requestedSpecs.Length);
        foreach (var spec in requestedSpecs)
        {
            if (!grouped.TryGetValue(spec.CoinMetricsId, out var series) || series.Length == 0)
            {
                continue;
            }

            var latest = series[^1];
            var currentPrice = decimal.Round(latest.PriceUsd!.Value, 10, MidpointRounding.ToEven);

            decimal? change = null;
            decimal? changePercent = null;
            if (series.Length >= 2)
            {
                var previous = series[^2];
                (change, changePercent) = ComputeDailyChange(previous.Date, previous.PriceUsd!.Value, latest.Date, currentPrice);
            }

            decimal? spotVolume = latest.ReportedSpotVolumeUsd is > 0m
                ? decimal.Round(latest.ReportedSpotVolumeUsd.Value, 4, MidpointRounding.ToEven)
                : null;

            decimal? marketCap = capByAssetDate.TryGetValue((spec.CoinMetricsId, latest.Date), out var capValue) && capValue > 0m
                ? decimal.Round(capValue, 4, MidpointRounding.ToEven)
                : null;

            var quoteTimestamp = new DateTimeOffset(latest.Date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), TimeSpan.Zero);
            var validity = (utcToday.DayNumber - latest.Date.DayNumber) > 2
                ? ValidityState.Stale
                : ValidityState.Valid;

            results.Add(new MarketAssetSnapshot(
                new AssetIdentifier(AssetClass.Cryptocurrency, "GLOBAL", spec.Symbol),
                spec.DisplayName,
                MarketCategory,
                "USD",
                currentPrice,
                change,
                changePercent,
                spotVolume,
                marketCap,
                Open: null,
                High: null,
                Low: null,
                Close: currentPrice,
                quoteTimestamp,
                ingestedAt,
                DataGranularity.Daily,
                validity,
                ProviderName,
                AttributionText));
        }

        return results
            .OrderByDescending(s => s.MarketCap ?? -1m)
            .ThenByDescending(s => s.Volume ?? -1m)
            .ThenBy(s => s.AssetId.Symbol, StringComparer.Ordinal)
            .ToArray();
    }

    public async Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        EnsureAuthorizedBaseAddress(_httpClient.BaseAddress);

        var normalized = symbol.Trim().ToUpperInvariant();
        if (!BySymbol.TryGetValue(normalized, out var spec))
        {
            return [];
        }

        var clampedTo = toDate > DateOnly.FromDateTime(DateTime.UtcNow)
            ? DateOnly.FromDateTime(DateTime.UtcNow)
            : toDate;
        var minFrom = clampedTo.AddDays(-MaxHistoryDays);
        var clampedFrom = fromDate < minFrom ? minFrom : fromDate;
        if (clampedFrom > clampedTo)
        {
            return [];
        }

        var rows = await FetchMetricPagesAsync(
            spec.CoinMetricsId,
            "PriceUSD,volume_reported_spot_usd_1d",
            clampedFrom,
            clampedTo,
            pageSize: 500,
            cancellationToken);

        return rows
            .Where(r => r.PriceUsd is > 0m && r.Date >= clampedFrom && r.Date <= clampedTo)
            .GroupBy(r => r.Date)
            .Select(g => g.Last())
            .OrderBy(r => r.Date)
            .Select(r =>
            {
                var close = decimal.Round(r.PriceUsd!.Value, 10, MidpointRounding.ToEven);
                decimal? vol = r.ReportedSpotVolumeUsd is > 0m
                    ? decimal.Round(r.ReportedSpotVolumeUsd.Value, 4, MidpointRounding.ToEven)
                    : null;
                var ts = new DateTimeOffset(r.Date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), TimeSpan.Zero);
                return new MarketOhlcBar(ts, close, close, close, close, vol, ProviderName);
            })
            .ToArray();
    }

    private async Task<List<MetricRow>> FetchMetricPagesAsync(
        string assetsCsv,
        string metricsCsv,
        DateOnly startDate,
        DateOnly? endDate,
        int pageSize,
        CancellationToken cancellationToken)
    {
        var allRows = new List<MetricRow>();
        string? nextPageToken = null;
        var seenTokens = new HashSet<string>(StringComparer.Ordinal);

        for (var page = 0; page < MaxPages; page++)
        {
            var relativeUri = BuildAuthorizedTimeseriesUri(assetsCsv, metricsCsv, startDate, endDate, pageSize, nextPageToken);

            var sw = Stopwatch.StartNew();
            try
            {
                using var response = await _httpClient.GetAsync(relativeUri, cancellationToken);
                if (!response.IsSuccessStatusCode)
                {
                    sw.Stop();
                    _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                    var errorCode = response.StatusCode == HttpStatusCode.TooManyRequests
                        ? ExternalProviderErrorCode.RateLimited
                        : ExternalProviderErrorCode.UpstreamUnavailable;
                    throw new ExternalProviderException(
                        ProviderName,
                        errorCode,
                        $"Coin Metrics Community API returned HTTP {(int)response.StatusCode}.",
                        (int)response.StatusCode);
                }

                await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
                using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

                if (doc.RootElement.TryGetProperty("error", out var errEl) && errEl.ValueKind == JsonValueKind.Object)
                {
                    sw.Stop();
                    _telemetry.RecordProviderCall(ProviderSlug, "semantic_error", sw.Elapsed.TotalMilliseconds);
                    throw new ExternalProviderException(
                        ProviderName,
                        ExternalProviderErrorCode.InvalidPayload,
                        "Coin Metrics Community API returned a semantic error payload.");
                }

                var pageCount = ParseDataRows(doc.RootElement, allRows);
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);

                if (!doc.RootElement.TryGetProperty("next_page_token", out var tokenEl) ||
                    tokenEl.ValueKind != JsonValueKind.String)
                {
                    break;
                }

                var candidateToken = tokenEl.GetString();
                if (string.IsNullOrWhiteSpace(candidateToken))
                {
                    break;
                }

                if (!IsValidNextPageToken(candidateToken))
                {
                    throw new ExternalProviderException(
                        ProviderName,
                        ExternalProviderErrorCode.InvalidPayload,
                        "Coin Metrics Community API returned an invalid pagination token.");
                }

                // Guard against provider pagination loops or empty pages with repeating tokens.
                if (!seenTokens.Add(candidateToken) || pageCount == 0)
                {
                    break;
                }

                nextPageToken = candidateToken;
            }
            catch (ExternalProviderException)
            {
                throw;
            }
            catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "error", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(
                    ProviderName,
                    ExternalProviderErrorCode.UpstreamUnavailable,
                    "Failed to retrieve data from Coin Metrics Community API.",
                    innerException: ex);
            }
        }

        return allRows;
    }

    public static string BuildAuthorizedTimeseriesUri(
        string assetsCsv,
        string metricsCsv,
        DateOnly startDate,
        DateOnly? endDate,
        int pageSize,
        string? nextPageToken)
    {
        var query = $"timeseries/asset-metrics?assets={Uri.EscapeDataString(assetsCsv)}&metrics={Uri.EscapeDataString(metricsCsv)}&frequency=1d&start_time={startDate:yyyy-MM-dd}&page_size={pageSize}";
        if (endDate.HasValue)
        {
            query += $"&end_time={endDate.Value:yyyy-MM-dd}";
        }

        if (!string.IsNullOrEmpty(nextPageToken))
        {
            if (!IsValidNextPageToken(nextPageToken))
            {
                throw new ExternalProviderException(
                    ProviderName,
                    ExternalProviderErrorCode.InvalidPayload,
                    "Invalid pagination token rejected before request construction.");
            }

            query += $"&next_page_token={Uri.EscapeDataString(nextPageToken)}";
        }

        return query;
    }

    public static void EnsureAuthorizedBaseAddress(Uri? baseAddress)
    {
        if (baseAddress is null || !baseAddress.IsAbsoluteUri)
        {
            throw new ExternalProviderException(
                ProviderName,
                ExternalProviderErrorCode.UpstreamUnavailable,
                "Coin Metrics base address is not configured.");
        }

        var isOfficialHttps =
            baseAddress.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase) &&
            baseAddress.Host.Equals("community-api.coinmetrics.io", StringComparison.OrdinalIgnoreCase) &&
            baseAddress.AbsolutePath.StartsWith("/v4", StringComparison.OrdinalIgnoreCase);

        var isLoopbackTest =
            (baseAddress.Scheme.Equals(Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
             baseAddress.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)) &&
            (baseAddress.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
             baseAddress.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase));

        if (!isOfficialHttps && !isLoopbackTest)
        {
            throw new ExternalProviderException(
                ProviderName,
                ExternalProviderErrorCode.UpstreamUnavailable,
                "Rejected unauthorized Coin Metrics host/scheme.");
        }
    }

    public static bool IsValidNextPageToken(string? token) =>
        !string.IsNullOrWhiteSpace(token) && NextPageTokenRegex().IsMatch(token);

    public static (decimal? Change, decimal? ChangePercent) ComputeDailyChange(
        DateOnly previousDate,
        decimal previousPrice,
        DateOnly currentDate,
        decimal currentPrice)
    {
        // Only compute daily percentage change across strictly consecutive calendar observations (1d apart).
        if (previousPrice <= 0m || currentPrice <= 0m || (currentDate.DayNumber - previousDate.DayNumber) != 1)
        {
            return (null, null);
        }

        var change = decimal.Round(currentPrice - previousPrice, 10, MidpointRounding.ToEven);
        var pct = decimal.Round(((currentPrice / previousPrice) - 1m) * 100m, 6, MidpointRounding.ToEven);
        return (change, pct);
    }

    private static CryptoAssetSpec[] ResolveRequestedSpecs(IReadOnlyCollection<string>? symbols)
    {
        if (symbols is null || symbols.Count == 0)
        {
            return SupportedAssets;
        }

        var list = new List<CryptoAssetSpec>(symbols.Count);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in symbols)
        {
            if (string.IsNullOrWhiteSpace(raw))
            {
                continue;
            }

            var key = raw.Trim();
            if ((BySymbol.TryGetValue(key, out var spec) || ByCoinMetricsId.TryGetValue(key, out spec)) &&
                seen.Add(spec.Symbol))
            {
                list.Add(spec);
            }
        }

        return [.. list];
    }

    private static int ParseDataRows(JsonElement root, List<MetricRow> target)
    {
        if (!root.TryGetProperty("data", out var dataEl) || dataEl.ValueKind != JsonValueKind.Array)
        {
            return 0;
        }

        var added = 0;
        foreach (var el in dataEl.EnumerateArray())
        {
            if (el.ValueKind != JsonValueKind.Object)
            {
                continue;
            }

            var asset = el.TryGetProperty("asset", out var aEl) && aEl.ValueKind == JsonValueKind.String
                ? aEl.GetString()?.Trim().ToLowerInvariant()
                : null;
            if (string.IsNullOrEmpty(asset) || !ByCoinMetricsId.ContainsKey(asset))
            {
                continue;
            }

            var timeStr = el.TryGetProperty("time", out var tEl) && tEl.ValueKind == JsonValueKind.String
                ? tEl.GetString()
                : null;
            if (string.IsNullOrWhiteSpace(timeStr) ||
                !DateTimeOffset.TryParse(timeStr, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var parsedTs))
            {
                continue;
            }

            var date = DateOnly.FromDateTime(parsedTs.UtcDateTime);
            var price = TryReadPositiveDecimal(el, "PriceUSD");
            var marketCap = TryReadPositiveDecimal(el, "CapMrktCurUSD");
            var spotVol = TryReadPositiveDecimal(el, "volume_reported_spot_usd_1d");

            if (price is null && marketCap is null && spotVol is null)
            {
                continue;
            }

            target.Add(new MetricRow(asset, date, price, marketCap, spotVol));
            added++;
        }

        return added;
    }

    private static decimal? TryReadPositiveDecimal(JsonElement obj, string propertyName)
    {
        if (!obj.TryGetProperty(propertyName, out var prop))
        {
            return null;
        }

        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetDecimal(out var numeric) && numeric > 0m)
        {
            return numeric;
        }

        if (prop.ValueKind == JsonValueKind.String)
        {
            var raw = prop.GetString()?.Trim();
            if (!string.IsNullOrEmpty(raw) &&
                decimal.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed) &&
                parsed > 0m)
            {
                return parsed;
            }
        }

        return null;
    }

    private readonly record struct MetricRow(
        string AssetId,
        DateOnly Date,
        decimal? PriceUsd,
        decimal? MarketCap,
        decimal? ReportedSpotVolumeUsd);

    [GeneratedRegex("^[A-Za-z0-9._~+/=-]{1,512}$", RegexOptions.CultureInvariant)]
    private static partial Regex NextPageTokenRegex();
}
