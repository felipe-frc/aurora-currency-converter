using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Infrastructure.Configuration;
using Microsoft.Extensions.Options;

namespace Aurora.Infrastructure.Providers;

public sealed class BlsEconomicIndicatorProvider : IEconomicIndicatorProvider
{
    private const string AttributionText = "Source: U.S. Bureau of Labor Statistics (BLS Public Data API v2 — Public Domain)";
    private const string ProviderDisplayName = "BLS API v2";
    private const string TimeZoneUs = "America/New_York";

    private static readonly IReadOnlyList<EconomicSeriesDescriptor> Catalog =
    [
        new("US_BLS_CPI_U", "CUSR0000SA0", "US", "CPI-U EUA (Índice de Preços ao Consumidor)", "US CPI-U All Items Index", "Índice (1982-84=100)", DataGranularity.Monthly, TimeZoneUs, ProviderDisplayName, AttributionText),
        new("US_BLS_CORE_CPI", "CUSR0000SA0L1E", "US", "Core CPI EUA (Núcleo de Inflação — Índice)", "US Core CPI-U Index (Ex Food & Energy)", "Índice (1982-84=100)", DataGranularity.Monthly, TimeZoneUs, ProviderDisplayName, AttributionText),
        new("US_BLS_PPI_FINAL", "WPSFD4", "US", "PPI EUA (Preços ao Produtor — Demanda Final)", "US PPI Final Demand Index", "Índice (Nov 2009=100)", DataGranularity.Monthly, TimeZoneUs, ProviderDisplayName, AttributionText),
        new("US_BLS_UNEMPLOYMENT", "LNS14000000", "US", "Taxa de Desemprego EUA (Mensal — BLS)", "US Unemployment Rate (Monthly, SA)", "%", DataGranularity.Monthly, TimeZoneUs, ProviderDisplayName, AttributionText),
        new("US_BLS_NONFARM_PAYROLLS", "CES0000000001", "US", "Nonfarm Payrolls EUA (Emprego Não Agrícola)", "US Total Nonfarm Payrolls (SA)", "mil empregos", DataGranularity.Monthly, TimeZoneUs, ProviderDisplayName, AttributionText),
        new("US_BLS_AVG_HOURLY_EARNINGS", "CES0500000003", "US", "Salário Médio por Hora EUA (Setor Privado)", "US Average Hourly Earnings (Private)", "USD/hora", DataGranularity.Monthly, TimeZoneUs, ProviderDisplayName, AttributionText),
    ];

    private readonly HttpClient _httpClient;
    private readonly ProviderOptions _options;
    private readonly IFinancialTelemetry _telemetry;

    public BlsEconomicIndicatorProvider(
        HttpClient httpClient,
        IOptions<ProviderOptions> options,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "bls-v2";
    public bool IsEnabled => _options.Bls.IsOperational;

    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries =>
        IsEnabled ? Catalog : [];

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        ProviderDisplayName,
        "economics",
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.CredentialRequired,
        RequiresApiKey: true,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "Domínio Público (Governo Federal dos EUA — BLS ToS com atribuição e data de acesso)",
        AttributionText: AttributionText,
        DocumentationUrl: "https://www.bls.gov/developers/",
        RateLimitSummary: "API v2 registrada: 500 consultas/dia, até 50 séries/consulta e 20 anos",
        UnavailabilityReason: IsEnabled
            ? null
            : "Chave BLS v2 ausente ou inválida (Providers:Bls:ApiKey). Regrave com scripts/Save-AuroraSecret.ps1 -Provider BLS.");

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        if (!IsEnabled)
        {
            return [];
        }

        var descriptor = Catalog.FirstOrDefault(c => string.Equals(c.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported BLS indicator: {indicatorCode}");

        var payload = new
        {
            seriesid = new[] { descriptor.SourceSeriesCode },
            startyear = fromDate.Year.ToString(CultureInfo.InvariantCulture),
            endyear = toDate.Year.ToString(CultureInfo.InvariantCulture),
            registrationkey = _options.Bls.ApiKey!.Trim(),
        };

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.PostAsJsonAsync("timeseries/data/", payload, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                var code = response.StatusCode == HttpStatusCode.TooManyRequests
                    ? ExternalProviderErrorCode.RateLimited
                    : ExternalProviderErrorCode.UpstreamUnavailable;
                throw new ExternalProviderException(ProviderDisplayName, code, $"BLS API returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!doc.RootElement.TryGetProperty("Results", out var resultsEl) ||
                !resultsEl.TryGetProperty("series", out var seriesEl) ||
                seriesEl.ValueKind != JsonValueKind.Array ||
                seriesEl.GetArrayLength() == 0)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var dataArr = seriesEl[0].GetProperty("data");
            var ingestedAt = DateTimeOffset.UtcNow;
            var observations = new List<EconomicIndicatorObservation>();

            foreach (var item in dataArr.EnumerateArray())
            {
                var yearStr = item.TryGetProperty("year", out var yEl) ? yEl.GetString() : null;
                var periodStr = item.TryGetProperty("period", out var pEl) ? pEl.GetString() : null;
                var valStr = item.TryGetProperty("value", out var vEl) ? vEl.GetString() : null;

                if (string.IsNullOrWhiteSpace(yearStr) ||
                    string.IsNullOrWhiteSpace(periodStr) ||
                    !periodStr.StartsWith('M') ||
                    periodStr == "M13" ||
                    !int.TryParse(yearStr, NumberStyles.None, CultureInfo.InvariantCulture, out var year) ||
                    !int.TryParse(periodStr[1..], NumberStyles.None, CultureInfo.InvariantCulture, out var month) ||
                    month is < 1 or > 12 ||
                    !decimal.TryParse(valStr?.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var numericVal))
                {
                    continue;
                }

                var refDate = new DateOnly(year, month, 1);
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
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not ExternalProviderException && !cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "BLS API request failed.", null, ex);
        }
    }
}
