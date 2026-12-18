using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Aurora.Application.Abstractions;
using Aurora.Application.Observatory;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;

namespace Aurora.Infrastructure.Providers;

public sealed class FrankfurterExchangeRateProvider : IExchangeRateProvider, IReferenceExchangeRateProvider
{
    // ARS is not published by the ECB/Frankfurter reference feed; handled cleanly via SupportsPair.
    private static readonly HashSet<string> UnsupportedByEcb = new(StringComparer.Ordinal) { "ARS" };
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public FrankfurterExchangeRateProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "frankfurter-ecb";
    public string DisplayName => "ECB/Frankfurter";
    public int Priority => 10;

    public bool SupportsPair(CurrencyPair pair) =>
        !pair.IsIdentity &&
        Iso4217Catalog.IsSupported(pair.Base) &&
        Iso4217Catalog.IsSupported(pair.Quote) &&
        !UnsupportedByEcb.Contains(pair.Base.Value) &&
        !UnsupportedByEcb.Contains(pair.Quote.Value);

    public async Task<IReadOnlyList<ExchangeRate>> FetchLatestRatesAsync(
        CurrencyCode baseCurrency,
        IReadOnlyCollection<CurrencyCode> targetCurrencies,
        CancellationToken cancellationToken)
    {
        var supportedTargets = targetCurrencies
            .Where(t => SupportsPair(new CurrencyPair(baseCurrency, t)))
            .Select(t => t.Value)
            .Distinct(StringComparer.Ordinal)
            .ToArray();

        if (supportedTargets.Length == 0)
        {
            return [];
        }

        var quotesParam = string.Join(",", supportedTargets.Select(Uri.EscapeDataString));
        var relativePath = $"rates?base={Uri.EscapeDataString(baseCurrency.Value)}&quotes={quotesParam}";
        return await ExecuteRatesQueryAsync(relativePath, cancellationToken);
    }

    public async Task<IReadOnlyList<ExchangeRate>> FetchHistoricalRatesAsync(
        CurrencyPair pair,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        if (!SupportsPair(pair))
        {
            return [];
        }

        var relativePath =
            $"rates?base={Uri.EscapeDataString(pair.Base.Value)}&quotes={Uri.EscapeDataString(pair.Quote.Value)}&from={fromDate:yyyy-MM-dd}&to={toDate:yyyy-MM-dd}";
        return await ExecuteRatesQueryAsync(relativePath, cancellationToken);
    }

    private async Task<IReadOnlyList<ExchangeRate>> ExecuteRatesQueryAsync(
        string relativePath,
        CancellationToken cancellationToken, bool ecbOnly = false, bool monthly = false)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(relativePath, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);

                var code = response.StatusCode switch
                {
                    HttpStatusCode.TooManyRequests => ExternalProviderErrorCode.RateLimited,
                    HttpStatusCode.NotFound or HttpStatusCode.UnprocessableEntity => ExternalProviderErrorCode.UnsupportedSymbol,
                    _ => ExternalProviderErrorCode.UpstreamUnavailable,
                };

                throw new ExternalProviderException(
                    DisplayName,
                    code,
                    $"Frankfurter v2 returned HTTP {(int)response.StatusCode}.",
                    (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            List<FrankfurterRateDto>? rows;
            try
            {
                rows = await JsonSerializer.DeserializeAsync<List<FrankfurterRateDto>>(stream, JsonOptions, cancellationToken);
            }
            catch (JsonException ex)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "invalid_json", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(DisplayName, ExternalProviderErrorCode.InvalidPayload, "Frankfurter returned malformed JSON.", null, ex);
            }

            if (rows is null || rows.Count == 0)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var ingestedAtUtc = DateTimeOffset.UtcNow;
            var mapped = new List<ExchangeRate>(rows.Count);

            foreach (var row in rows)
            {
                if (ecbOnly && row.Base == row.Quote) continue;
                if (string.IsNullOrWhiteSpace(row.Base) ||
                    string.IsNullOrWhiteSpace(row.Quote) ||
                    string.IsNullOrWhiteSpace(row.Date) ||
                    !DateOnly.TryParseExact(row.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var refDate) ||
                    row.Rate is null ||
                    row.Rate <= 0m ||
                    row.Rate > ExchangeRate.MaxExchangeRate)
                {
                    throw new ExternalProviderException(DisplayName, ExternalProviderErrorCode.InvalidPayload, "Frankfurter returned an invalid rate entry.");
                }

                // ECB reference rates are published strictly on TARGET business days (Mon-Fri).
                // Ignore weekend forward-filled calendar rows so they are never persisted as official publications.
                if (!monthly && refDate.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                {
                    continue;
                }

                // ECB official reference cut occurs around 16:00 CET (~15:00 UTC)
                var referenceUtc = new DateTimeOffset(refDate.ToDateTime(ecbOnly ? TimeOnly.MinValue : new TimeOnly(15, 0, 0)), TimeSpan.Zero);
                var pair = new CurrencyPair(CurrencyCode.Parse(row.Base), CurrencyCode.Parse(row.Quote));
                mapped.Add(new ExchangeRate(pair, row.Rate.Value, referenceUtc, ingestedAtUtc, ecbOnly ? ObservatoryCatalog.FxProvider : DisplayName, monthly ? DataGranularity.Monthly : DataGranularity.Daily, ValidityState.Valid));
            }

            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
            return mapped;
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "timeout", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(DisplayName, ExternalProviderErrorCode.Timeout, "Frankfurter request timed out.", null, ex);
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "network_error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(DisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "Frankfurter could not be reached.", null, ex);
        }
    }

    public Task<IReadOnlyList<ExchangeRate>> FetchGlobalReferenceRatesAsync(DateOnly? from, CancellationToken cancellationToken)
    {
        var path = "rates?base=USD&providers=ECB";
        if (from is not null) path += $"&from={from:yyyy-MM-dd}&group=month";
        return ExecuteRatesQueryAsync(path, cancellationToken, ecbOnly: true, monthly: from is not null);
    }

    private sealed class FrankfurterRateDto
    {
        [JsonPropertyName("date")]
        public string? Date { get; set; }

        [JsonPropertyName("base")]
        public string? Base { get; set; }

        [JsonPropertyName("quote")]
        public string? Quote { get; set; }

        [JsonPropertyName("rate")]
        public decimal? Rate { get; set; }
    }
}
