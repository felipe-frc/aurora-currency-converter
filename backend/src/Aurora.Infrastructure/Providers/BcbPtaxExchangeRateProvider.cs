using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;

namespace Aurora.Infrastructure.Providers;

public sealed class BcbPtaxExchangeRateProvider : IExchangeRateProvider
{
    private static readonly HashSet<string> SupportedPtaxCurrencies = new(StringComparer.Ordinal)
    {
        "AUD", "CAD", "CHF", "DKK", "EUR", "GBP", "JPY", "NOK", "SEK", "USD",
    };

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan BrasiliaUtcOffset = TimeSpan.FromHours(-3);

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public BcbPtaxExchangeRateProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "bcb-ptax";
    public string DisplayName => "BCB/PTAX";
    public int Priority => 20;

    public bool SupportsPair(CurrencyPair pair)
    {
        if (pair.IsIdentity)
        {
            return false;
        }

        return (pair.Base.Value == "BRL" && SupportedPtaxCurrencies.Contains(pair.Quote.Value)) ||
               (pair.Quote.Value == "BRL" && SupportedPtaxCurrencies.Contains(pair.Base.Value));
    }

    public async Task<IReadOnlyList<ExchangeRate>> FetchLatestRatesAsync(
        CurrencyCode baseCurrency,
        IReadOnlyCollection<CurrencyCode> targetCurrencies,
        CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var from = today.AddDays(-7); // Cover weekends/holidays to capture latest official PTAX closing
        var results = new List<ExchangeRate>();

        foreach (var target in targetCurrencies)
        {
            var pair = new CurrencyPair(baseCurrency, target);
            if (!SupportsPair(pair))
            {
                continue;
            }

            var series = await FetchHistoricalRatesAsync(pair, from, today, cancellationToken);
            var latest = series.OrderByDescending(r => r.ReferenceTimestamp).FirstOrDefault();
            if (latest is not null)
            {
                results.Add(latest);
            }
        }

        return results;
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

        var foreignCurrency = pair.Base.Value == "BRL" ? pair.Quote : pair.Base;
        var invertToBrlBase = pair.Base.Value == "BRL";

        var relativeUrl =
            $"CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@moeda='{Uri.EscapeDataString(foreignCurrency.Value)}'&@dataInicial='{fromDate:MM-dd-yyyy}'&@dataFinalCotacao='{toDate:MM-dd-yyyy}'&$format=json";

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(relativeUrl, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                var code = response.StatusCode == HttpStatusCode.TooManyRequests
                    ? ExternalProviderErrorCode.RateLimited
                    : ExternalProviderErrorCode.UpstreamUnavailable;
                throw new ExternalProviderException(DisplayName, code, $"BCB PTAX returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            PtaxEnvelope? payload;
            try
            {
                payload = await JsonSerializer.DeserializeAsync<PtaxEnvelope>(stream, JsonOptions, cancellationToken);
            }
            catch (JsonException ex)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "invalid_json", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(DisplayName, ExternalProviderErrorCode.InvalidPayload, "BCB PTAX returned malformed JSON.", null, ex);
            }

            if (payload?.Value is null || payload.Value.Count == 0)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var ingestedAtUtc = DateTimeOffset.UtcNow;
            var dailyClosing = payload.Value
                .Where(v => v.CotacaoVenda is > 0m && !string.IsNullOrWhiteSpace(v.DataHoraCotacao))
                .Select(v => (Dto: v, ParsedTime: ParsePtaxTimestamp(v.DataHoraCotacao!)))
                .Where(x => x.ParsedTime.HasValue)
                .GroupBy(x => DateOnly.FromDateTime(x.ParsedTime!.Value.DateTime))
                .Select(g =>
                {
                    var closing = g.Where(x => string.Equals(x.Dto.TipoBoletim, "Fechamento", StringComparison.OrdinalIgnoreCase))
                        .OrderByDescending(x => x.ParsedTime)
                        .FirstOrDefault();
                    return closing.Dto is not null ? closing : g.OrderByDescending(x => x.ParsedTime).First();
                })
                .OrderBy(x => x.ParsedTime)
                .ToArray();

            var results = new List<ExchangeRate>(dailyClosing.Length);
            var brl = new CurrencyCode("BRL");

            foreach (var (dto, parsedTime) in dailyClosing)
            {
                var foreignToBrl = new ExchangeRate(
                    new CurrencyPair(foreignCurrency, brl),
                    dto.CotacaoVenda!.Value,
                    parsedTime!.Value.ToUniversalTime(),
                    ingestedAtUtc,
                    DisplayName,
                    DataGranularity.Daily,
                    ValidityState.Valid);

                results.Add(invertToBrlBase ? foreignToBrl.Invert() : foreignToBrl);
            }

            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
            return results;
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "timeout", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(DisplayName, ExternalProviderErrorCode.Timeout, "BCB PTAX request timed out.", null, ex);
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "network_error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(DisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "BCB PTAX could not be reached.", null, ex);
        }
    }

    private static DateTimeOffset? ParsePtaxTimestamp(string raw)
    {
        if (DateTime.TryParse(raw.Trim(), CultureInfo.InvariantCulture, DateTimeStyles.None, out var localDt))
        {
            return new DateTimeOffset(DateTime.SpecifyKind(localDt, DateTimeKind.Unspecified), BrasiliaUtcOffset);
        }

        return null;
    }

    private sealed class PtaxEnvelope
    {
        [JsonPropertyName("value")]
        public List<PtaxItemDto>? Value { get; set; }
    }

    private sealed class PtaxItemDto
    {
        [JsonPropertyName("cotacaoCompra")]
        public decimal? CotacaoCompra { get; set; }

        [JsonPropertyName("cotacaoVenda")]
        public decimal? CotacaoVenda { get; set; }

        [JsonPropertyName("dataHoraCotacao")]
        public string? DataHoraCotacao { get; set; }

        [JsonPropertyName("tipoBoletim")]
        public string? TipoBoletim { get; set; }
    }
}
