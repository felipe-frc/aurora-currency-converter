using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

/// <summary>
/// Official Eurostat Dissemination Statistics API v1.0 (JSON-stat 2.0) provider.
/// Covers Euro Area (EA21) monthly HICP inflation (COICOP 2018 / prc_hicp_minr),
/// monthly unemployment rate (une_rt_m), and quarterly real GDP growth (namq_10_gdp).
/// </summary>
public sealed class EurostatEconomicIndicatorProvider : IEconomicIndicatorProvider
{
    private const string AttributionText = "Source: Eurostat — European Commission Statistical Office (Open Data)";
    private const string ProviderDisplayName = "Eurostat";
    private const string TimeZoneEu = "Europe/Brussels";

    private sealed record EurostatMapping(
        EconomicSeriesDescriptor Descriptor,
        string DatasetQuery);

    private static readonly IReadOnlyList<EurostatMapping> Mappings =
    [
        new(
            new("EU_EUROSTAT_HICP_YOY", "prc_hicp_minr:EA21", "EU", "Inflação Zona do Euro (HICP 12m — Eurostat)", "Euro Area HICP Inflation YoY (Eurostat)", "% a.a.", DataGranularity.Monthly, TimeZoneEu, ProviderDisplayName, AttributionText),
            "prc_hicp_minr?geo=EA21&coicop18=TOTAL&unit=RCH_A&lastTimePeriod=36"),
        new(
            new("EU_EUROSTAT_UNEMPLOYMENT", "une_rt_m:EA21", "EU", "Desemprego Zona do Euro (Mensal SA — Eurostat)", "Euro Area Unemployment Rate (Monthly SA — Eurostat)", "%", DataGranularity.Monthly, TimeZoneEu, ProviderDisplayName, AttributionText),
            "une_rt_m?geo=EA21&s_adj=SA&age=TOTAL&sex=T&unit=PC_ACT&lastTimePeriod=36"),
        new(
            new("EU_EUROSTAT_GDP_QOQ", "namq_10_gdp:EA21", "EU", "PIB Zona do Euro (Crescimento Trimestral — Eurostat)", "Euro Area Real GDP Growth QoQ (Eurostat)", "% trimestral", DataGranularity.Quarterly, TimeZoneEu, ProviderDisplayName, AttributionText),
            "namq_10_gdp?geo=EA21&s_adj=SCA&na_item=B1GQ&unit=CLV_PCH_PRE&lastTimePeriod=16"),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public EurostatEconomicIndicatorProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "eurostat";
    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries => Mappings.Select(m => m.Descriptor).ToArray();

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported Eurostat indicator: {indicatorCode}");

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(mapping.DatasetQuery, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                var code = response.StatusCode == HttpStatusCode.TooManyRequests
                    ? ExternalProviderErrorCode.RateLimited
                    : ExternalProviderErrorCode.UpstreamUnavailable;
                throw new ExternalProviderException(ProviderDisplayName, code, $"Eurostat returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

            var observations = ParseJsonStat(doc.RootElement, mapping.Descriptor, fromDate, toDate);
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
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "Eurostat request failed.", null, ex);
        }
    }

    public static IReadOnlyList<EconomicIndicatorObservation> ParseJsonStat(
        JsonElement root,
        EconomicSeriesDescriptor descriptor,
        DateOnly fromDate,
        DateOnly toDate)
    {
        if (!root.TryGetProperty("dimension", out var dimEl) ||
            !dimEl.TryGetProperty("time", out var timeEl) ||
            !timeEl.TryGetProperty("category", out var catEl) ||
            !catEl.TryGetProperty("index", out var indexEl) ||
            !root.TryGetProperty("value", out var valueEl) ||
            valueEl.ValueKind != JsonValueKind.Object)
        {
            return [];
        }

        var idxToPeriod = new Dictionary<int, string>();
        if (indexEl.ValueKind == JsonValueKind.Object)
        {
            foreach (var prop in indexEl.EnumerateObject())
            {
                if (prop.Value.ValueKind == JsonValueKind.Number && prop.Value.TryGetInt32(out var pos))
                {
                    idxToPeriod[pos] = prop.Name;
                }
            }
        }
        else if (indexEl.ValueKind == JsonValueKind.Array)
        {
            var i = 0;
            foreach (var item in indexEl.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.String && item.GetString() is string p)
                {
                    idxToPeriod[i] = p;
                }

                i++;
            }
        }

        var ingestedAt = DateTimeOffset.UtcNow;
        var results = new List<EconomicIndicatorObservation>();

        foreach (var prop in valueEl.EnumerateObject())
        {
            if (!int.TryParse(prop.Name, NumberStyles.None, CultureInfo.InvariantCulture, out var pos) ||
                !idxToPeriod.TryGetValue(pos, out var period) ||
                !TryParseEurostatPeriod(period, out var refDate) ||
                prop.Value.ValueKind != JsonValueKind.Number ||
                !prop.Value.TryGetDecimal(out var val))
            {
                continue;
            }

            if (refDate < fromDate.AddYears(-3) || refDate > toDate.AddDays(31))
            {
                continue;
            }

            results.Add(new EconomicIndicatorObservation(
                descriptor.IndicatorCode,
                descriptor.SourceSeriesCode,
                descriptor.CountryCode,
                descriptor.NamePtBr,
                descriptor.NameEnUs,
                descriptor.Unit,
                descriptor.Frequency,
                descriptor.TimeZoneId,
                decimal.Round(val, 6, MidpointRounding.ToEven),
                refDate,
                ingestedAt,
                descriptor.Provider,
                descriptor.Attribution));
        }

        return results.OrderBy(o => o.ReferenceDate).ToArray();
    }

    public static bool TryParseEurostatPeriod(string period, out DateOnly date)
    {
        date = default;
        var p = period.Trim();
        // Monthly: YYYY-MM
        if (p.Length == 7 && p[4] == '-' &&
            int.TryParse(p[..4], NumberStyles.None, CultureInfo.InvariantCulture, out var y) &&
            int.TryParse(p[5..], NumberStyles.None, CultureInfo.InvariantCulture, out var m) &&
            m is >= 1 and <= 12)
        {
            date = new DateOnly(y, m, 1);
            return true;
        }

        // Quarterly: YYYY-Q1..Q4
        if (p.Length == 7 && p[4] == '-' && p[5] == 'Q' &&
            int.TryParse(p[..4], NumberStyles.None, CultureInfo.InvariantCulture, out var qy) &&
            int.TryParse(p[6..], NumberStyles.None, CultureInfo.InvariantCulture, out var q) &&
            q is >= 1 and <= 4)
        {
            var endMonth = q * 3;
            date = new DateOnly(qy, endMonth, DateTime.DaysInMonth(qy, endMonth));
            return true;
        }

        return false;
    }
}
