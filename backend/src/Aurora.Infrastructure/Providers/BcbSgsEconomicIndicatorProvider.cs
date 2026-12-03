using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

public sealed class BcbSgsEconomicIndicatorProvider : IEconomicIndicatorProvider
{
    private const string AttributionText = "Fonte: Banco Central do Brasil — SGS (Dados Abertos / ODbL)";
    private const string ProviderDisplayName = "BCB/SGS";
    private const string TimeZoneSP = "America/Sao_Paulo";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static readonly IReadOnlyList<EconomicSeriesDescriptor> Catalog =
    [
        new("BR_SELIC_TARGET", "432", "BR", "Taxa Selic Meta", "Selic Target Rate", "% a.a.", DataGranularity.Daily, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_SELIC_DAILY", "11", "BR", "Taxa Selic Diária", "Selic Daily Rate", "% a.d.", DataGranularity.Daily, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_IPCA_MONTHLY", "433", "BR", "IPCA — Inflação Oficial Mensal", "IPCA Monthly Inflation", "% a.m.", DataGranularity.Monthly, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_IPCA_12M", "13522", "BR", "IPCA — Acumulado em 12 Meses", "IPCA 12-Month Accumulated", "% a.a.", DataGranularity.Monthly, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_INPC_MONTHLY", "188", "BR", "INPC — Inflação Mensal", "INPC Monthly Inflation", "% a.m.", DataGranularity.Monthly, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_CDI_DAILY", "12", "BR", "Taxa CDI Diária", "CDI Daily Rate", "% a.d.", DataGranularity.Daily, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_IGPM_MONTHLY", "189", "BR", "IGP-M Mensal", "IGP-M Monthly Index", "% a.m.", DataGranularity.Monthly, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_UNEMPLOYMENT_PNAD", "24369", "BR", "Taxa de Desocupação (PNAD Contínua)", "Unemployment Rate (PNAD)", "%", DataGranularity.Monthly, TimeZoneSP, ProviderDisplayName, AttributionText),
        new("BR_GDP_GROWTH_ANNUAL", "7326", "BR", "PIB — Variação Real Anual", "Brazil Annual Real GDP Growth", "% a.a.", DataGranularity.Historical, TimeZoneSP, ProviderDisplayName, AttributionText),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public BcbSgsEconomicIndicatorProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "bcb-sgs";
    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries => Catalog;

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var descriptor = Catalog.FirstOrDefault(c => string.Equals(c.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported BCB SGS indicator: {indicatorCode}");

        var effectiveFrom = descriptor.Frequency == DataGranularity.Historical && fromDate > toDate.AddYears(-5)
            ? toDate.AddYears(-5)
            : fromDate;

        var relativePath =
            $"dados/serie/bcdata.sgs.{Uri.EscapeDataString(descriptor.SourceSeriesCode)}/dados?formato=json&dataInicial={effectiveFrom:dd/MM/yyyy}&dataFinal={toDate:dd/MM/yyyy}";

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(relativePath, cancellationToken);
            HttpResponseMessage activeResponse = response;
            HttpResponseMessage? fallbackResponse = null;

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                // BCB SGS returns HTTP 404 when no observation falls inside a narrow date window (e.g. annual series 7326).
                fallbackResponse = await _httpClient.GetAsync(
                    $"dados/serie/bcdata.sgs.{Uri.EscapeDataString(descriptor.SourceSeriesCode)}/dados/ultimos/10?formato=json",
                    cancellationToken);
                activeResponse = fallbackResponse;
            }

            try
            {
                if (!activeResponse.IsSuccessStatusCode)
                {
                    sw.Stop();
                    _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)activeResponse.StatusCode}", sw.Elapsed.TotalMilliseconds);
                    var code = activeResponse.StatusCode == HttpStatusCode.TooManyRequests
                        ? ExternalProviderErrorCode.RateLimited
                        : ExternalProviderErrorCode.UpstreamUnavailable;
                    throw new ExternalProviderException(ProviderDisplayName, code, $"BCB SGS returned HTTP {(int)activeResponse.StatusCode}.", (int)activeResponse.StatusCode);
                }

                await using var stream = await activeResponse.Content.ReadAsStreamAsync(cancellationToken);
                List<SgsPointDto>? points;
                try
                {
                    points = await JsonSerializer.DeserializeAsync<List<SgsPointDto>>(stream, JsonOptions, cancellationToken);
                }
                catch (JsonException ex)
                {
                    sw.Stop();
                    _telemetry.RecordProviderCall(ProviderSlug, "invalid_json", sw.Elapsed.TotalMilliseconds);
                    throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.InvalidPayload, "BCB SGS returned invalid JSON.", null, ex);
                }

                if (points is null || points.Count == 0)
                {
                    sw.Stop();
                    _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                    return [];
                }

                var ingestedAt = DateTimeOffset.UtcNow;
                var observations = new List<EconomicIndicatorObservation>(points.Count);
                foreach (var point in points)
                {
                    if (string.IsNullOrWhiteSpace(point.Data) ||
                        string.IsNullOrWhiteSpace(point.Valor) ||
                        !DateOnly.TryParseExact(point.Data.Trim(), "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var refDate) ||
                        !decimal.TryParse(point.Valor.Trim().Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var numericVal))
                    {
                        continue;
                    }

                    observations.Add(new EconomicIndicatorObservation(
                        descriptor.IndicatorCode,
                        descriptor.SourceSeriesCode,
                        descriptor.CountryCode,
                        descriptor.NamePtBr,
                        descriptor.NameEnUs,
                        descriptor.Unit,
                        descriptor.Frequency,
                        descriptor.TimeZoneId,
                        numericVal,
                        refDate,
                        ingestedAt,
                        descriptor.Provider,
                        descriptor.Attribution));
                }

                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
                return observations;
            }
            finally
            {
                fallbackResponse?.Dispose();
            }
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "timeout", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.Timeout, "BCB SGS request timed out.", null, ex);
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "network_error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "BCB SGS could not be reached.", null, ex);
        }
    }

    private sealed class SgsPointDto
    {
        [JsonPropertyName("data")]
        public string? Data { get; set; }

        [JsonPropertyName("valor")]
        public string? Valor { get; set; }
    }
}
