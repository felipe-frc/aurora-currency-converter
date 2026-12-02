using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Infrastructure.Configuration;
using Microsoft.Extensions.Options;

namespace Aurora.Infrastructure.Providers;

public sealed class BeaEconomicIndicatorProvider : IEconomicIndicatorProvider
{
    private const string AttributionText = "Source: U.S. Bureau of Economic Analysis (BEA NIPA API — Public Domain)";
    private const string ProviderDisplayName = "BEA API";
    private const string TimeZoneUs = "America/New_York";

    private sealed record BeaMapping(
        EconomicSeriesDescriptor Descriptor,
        string TableName,
        string LineNumber,
        string Frequency,
        int? TargetUnitMult);

    private static readonly IReadOnlyList<BeaMapping> Mappings =
    [
        new(
            new("US_BEA_GDP_GROWTH_Q", "T10101:1", "US", "PIB Real EUA (Crescimento Trimestral Anualizado)", "US Real GDP Growth (Annualized Quarterly)", "% anualizado", DataGranularity.Quarterly, TimeZoneUs, ProviderDisplayName, AttributionText),
            "T10101", "1", "Q", null),
        new(
            new("US_BEA_GDP_NOMINAL", "T10105:1", "US", "PIB Nominal EUA (Trimestral, SAAR)", "US Nominal GDP (Quarterly, SAAR)", "USD bilhões", DataGranularity.Quarterly, TimeZoneUs, ProviderDisplayName, AttributionText),
            "T10105", "1", "Q", 9),
        new(
            new("US_BEA_GDP_REAL", "T10106:1", "US", "PIB Real EUA (USD Encadeados 2017, SAAR)", "US Real GDP (Chained 2017 USD, SAAR)", "USD bilhões", DataGranularity.Quarterly, TimeZoneUs, ProviderDisplayName, AttributionText),
            "T10106", "1", "Q", 9),
        new(
            new("US_BEA_PCE_INDEX", "T20304:1", "US", "Índice de Preços PCE EUA", "US PCE Price Index", "Índice (2017=100)", DataGranularity.Quarterly, TimeZoneUs, ProviderDisplayName, AttributionText),
            "T20304", "1", "Q", null),
        new(
            new("US_BEA_CORE_PCE_INDEX", "T20304:25", "US", "Core PCE EUA (Núcleo — Índice)", "US Core PCE Price Index", "Índice (2017=100)", DataGranularity.Quarterly, TimeZoneUs, ProviderDisplayName, AttributionText),
            "T20304", "25", "Q", null),
    ];

    private readonly HttpClient _httpClient;
    private readonly ProviderOptions _options;
    private readonly IFinancialTelemetry _telemetry;

    public BeaEconomicIndicatorProvider(
        HttpClient httpClient,
        IOptions<ProviderOptions> options,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "bea";
    public bool IsEnabled => _options.Bea.IsOperational;

    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries =>
        IsEnabled ? Mappings.Select(m => m.Descriptor).ToArray() : [];

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        ProviderDisplayName,
        "economics",
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.CredentialRequired,
        RequiresApiKey: true,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "Domínio Público (Governo Federal dos EUA — BEA Open Data)",
        AttributionText: AttributionText,
        DocumentationUrl: "https://apps.bea.gov/API/docs/index.htm",
        RateLimitSummary: "Gratuito com UserID registrado (100 req/min)",
        UnavailabilityReason: IsEnabled
            ? null
            : "Chave BEA ausente ou inválida (Providers:Bea:ApiKey). Regrave com scripts/Save-AuroraSecret.ps1 -Provider BEA.");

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

        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported BEA indicator: {indicatorCode}");

        var startYear = Math.Max(2015, fromDate.Year);
        var years = string.Join(',', Enumerable.Range(startYear, Math.Max(1, toDate.Year - startYear + 1)));
        var userId = _options.Bea.ApiKey!.Trim();
        var url =
            $"data/?UserID={Uri.EscapeDataString(userId)}&method=GetData&DataSetName=NIPA&TableName={mapping.TableName}&Frequency={mapping.Frequency}&Year={years}&ResultFormat=JSON";

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(url, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, $"BEA API returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!doc.RootElement.TryGetProperty("BEAAPI", out var apiEl) ||
                !apiEl.TryGetProperty("Results", out var resultsEl))
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            if (resultsEl.TryGetProperty("Error", out var errEl))
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "semantic_error", sw.Elapsed.TotalMilliseconds);
                var errMsg = errEl.TryGetProperty("APIErrorDescription", out var descEl)
                    ? descEl.GetString() ?? "BEA API semantic error."
                    : "BEA API semantic error.";
                throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.InvalidPayload, errMsg);
            }

            if (!resultsEl.TryGetProperty("Data", out var dataEl) ||
                dataEl.ValueKind != JsonValueKind.Array)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var ingestedAt = DateTimeOffset.UtcNow;
            var d = mapping.Descriptor;
            var observations = new List<EconomicIndicatorObservation>();

            foreach (var row in dataEl.EnumerateArray())
            {
                var lineNum = row.TryGetProperty("LineNumber", out var lEl) ? lEl.GetString() : null;
                if (!string.Equals(lineNum, mapping.LineNumber, StringComparison.Ordinal))
                {
                    continue;
                }

                var tp = row.TryGetProperty("TimePeriod", out var tEl) ? tEl.GetString() : null;
                var valStr = row.TryGetProperty("DataValue", out var vEl) ? vEl.GetString()?.Replace(",", "") : null;
                if (string.IsNullOrWhiteSpace(tp) ||
                    !TryParseBeaQuarter(tp, out var refDate) ||
                    !decimal.TryParse(valStr?.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var numericVal))
                {
                    continue;
                }

                int? sourceUnitMult = null;
                if (row.TryGetProperty("UNIT_MULT", out var multEl))
                {
                    if (multEl.ValueKind == JsonValueKind.Number && multEl.TryGetInt32(out var mInt))
                    {
                        sourceUnitMult = mInt;
                    }
                    else if (multEl.ValueKind == JsonValueKind.String &&
                             int.TryParse(multEl.GetString()?.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var mStr))
                    {
                        sourceUnitMult = mStr;
                    }
                }

                var normalizedVal = NormalizeBeaValue(numericVal, sourceUnitMult, mapping.TargetUnitMult);

                observations.Add(new EconomicIndicatorObservation(
                    d.IndicatorCode,
                    d.SourceSeriesCode,
                    d.CountryCode,
                    d.NamePtBr,
                    d.NameEnUs,
                    d.Unit,
                    d.Frequency,
                    d.TimeZoneId,
                    normalizedVal,
                    refDate,
                    ingestedAt,
                    d.Provider,
                    d.Attribution));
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
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "BEA API request failed.", null, ex);
        }
    }

    /// <summary>
    /// Normalizes a BEA NIPA observation value from its official UNIT_MULT (10^sourceUnitMult)
    /// into the canonical target scale (10^targetUnitMult). For example, NIPA T10105/T10106
    /// publish GDP levels in millions of USD (UNIT_MULT=6); normalizing to USD billions (target=9)
    /// divides by 10^(9-6) = 1,000 without arbitrary magic constants.
    /// </summary>
    public static decimal NormalizeBeaValue(decimal rawValue, int? sourceUnitMult, int? targetUnitMult)
    {
        if (!targetUnitMult.HasValue)
        {
            return decimal.Round(rawValue, 6, MidpointRounding.ToEven);
        }

        // BEA NIPA dollar level tables default to UNIT_MULT=6 (millions) if metadata omits it.
        var effectiveSource = sourceUnitMult ?? 6;
        var exponentDelta = targetUnitMult.Value - effectiveSource;
        if (exponentDelta == 0)
        {
            return decimal.Round(rawValue, 6, MidpointRounding.ToEven);
        }

        var factor = (decimal)Math.Pow(10.0, Math.Abs(exponentDelta));
        var scaled = exponentDelta > 0 ? rawValue / factor : rawValue * factor;
        return decimal.Round(scaled, 6, MidpointRounding.ToEven);
    }

    private static bool TryParseBeaQuarter(string timePeriod, out DateOnly date)
    {
        date = default;
        if (timePeriod.Length == 6 && timePeriod[4] == 'Q' &&
            int.TryParse(timePeriod[..4], NumberStyles.None, CultureInfo.InvariantCulture, out var year) &&
            int.TryParse(timePeriod[5..], NumberStyles.None, CultureInfo.InvariantCulture, out var q) &&
            q is >= 1 and <= 4)
        {
            var endMonth = q * 3;
            date = new DateOnly(year, endMonth, DateTime.DaysInMonth(year, endMonth));
            return true;
        }

        return false;
    }
}
