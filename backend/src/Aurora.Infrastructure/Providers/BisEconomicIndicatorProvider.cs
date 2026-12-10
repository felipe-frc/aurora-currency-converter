using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Application.Observatory;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

/// <summary>
/// Official BIS Data Portal SDMX-JSON v2 provider for Central Bank Policy Rates (WS_CBPOL).
/// Provides official US Federal Reserve Policy Rate without paid API keys.
/// </summary>
public sealed class BisEconomicIndicatorProvider : IEconomicIndicatorProvider, IGlobalEconomicProvider
{
    private const string AttributionText = "Source: Bank for International Settlements (BIS Central Bank Policy Rates — WS_CBPOL)";
    private const string ProviderDisplayName = "BIS Data Portal";
    private const string TimeZoneUs = "America/New_York";

    private sealed record BisMapping(
        EconomicSeriesDescriptor Descriptor,
        string SeriesKey);

    private static readonly IReadOnlyList<BisMapping> Mappings =
    [
        new(
            new("US_BIS_POLICY_RATE", "WS_CBPOL:D.US", "US", "Taxa Básica de Juros EUA (Fed Policy Rate — BIS)", "US Federal Reserve Policy Rate (BIS)", "% a.a.", DataGranularity.Daily, TimeZoneUs, ProviderDisplayName, AttributionText),
            "D.US"),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public BisEconomicIndicatorProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "bis-data";
    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries => Mappings.Select(m => m.Descriptor).ToArray();

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported BIS indicator: {indicatorCode}");

        var start = fromDate > toDate.AddDays(-90) ? toDate.AddDays(-90) : fromDate;
        var relativePath = $"{mapping.SeriesKey}?startPeriod={start:yyyy-MM-dd}&endPeriod={toDate:yyyy-MM-dd}&format=sdmx-json";

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(relativePath, cancellationToken);
            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, $"BIS Data API returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

            var results = ParseBisSdmxJson(doc.RootElement, mapping.Descriptor);
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
            return results;
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not ExternalProviderException && !cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "BIS Data API request failed.", null, ex);
        }
    }

    public static IReadOnlyList<EconomicIndicatorObservation> ParseBisSdmxJson(
        JsonElement root,
        EconomicSeriesDescriptor descriptor)
    {
        if (!root.TryGetProperty("data", out var dataEl))
        {
            dataEl = root;
        }

        if (!dataEl.TryGetProperty("dataSets", out var dataSets) || dataSets.GetArrayLength() == 0)
        {
            return [];
        }

        JsonElement structureEl;
        if (dataEl.TryGetProperty("structures", out var structs) && structs.ValueKind == JsonValueKind.Array && structs.GetArrayLength() > 0)
        {
            structureEl = structs[0];
        }
        else if (dataEl.TryGetProperty("structure", out var singleStruct))
        {
            structureEl = singleStruct;
        }
        else
        {
            return [];
        }

        if (!structureEl.TryGetProperty("dimensions", out var dimsEl) ||
            !dimsEl.TryGetProperty("observation", out var obsDims) ||
            obsDims.GetArrayLength() == 0 ||
            !obsDims[0].TryGetProperty("values", out var timeValues))
        {
            return [];
        }

        var dates = new List<DateOnly>();
        foreach (var tv in timeValues.EnumerateArray())
        {
            var id = tv.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
            if (DateOnly.TryParseExact(id, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt))
            {
                dates.Add(dt);
            }
            else
            {
                dates.Add(default);
            }
        }

        var ingestedAt = DateTimeOffset.UtcNow;
        var results = new List<EconomicIndicatorObservation>();

        if (dataSets[0].TryGetProperty("series", out var seriesObj))
        {
            foreach (var seriesProp in seriesObj.EnumerateObject())
            {
                if (!seriesProp.Value.TryGetProperty("observations", out var obsObj))
                {
                    continue;
                }

                foreach (var obsProp in obsObj.EnumerateObject())
                {
                    if (!int.TryParse(obsProp.Name, NumberStyles.None, CultureInfo.InvariantCulture, out var idx) ||
                        idx < 0 || idx >= dates.Count || dates[idx] == default)
                    {
                        continue;
                    }

                    if (obsProp.Value.ValueKind == JsonValueKind.Array && obsProp.Value.GetArrayLength() > 0)
                    {
                        var valEl = obsProp.Value[0];
                        decimal numericVal;
                        if (valEl.ValueKind == JsonValueKind.Number && valEl.TryGetDecimal(out var n))
                        {
                            numericVal = n;
                        }
                        else if (valEl.ValueKind == JsonValueKind.String &&
                                 decimal.TryParse(valEl.GetString()?.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var s))
                        {
                            numericVal = s;
                        }
                        else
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
                            decimal.Round(numericVal, 6, MidpointRounding.ToEven),
                            dates[idx],
                            ingestedAt,
                            descriptor.Provider,
                            descriptor.Attribution));
                    }
                }

                break;
            }
        }

        return results.OrderBy(o => o.ReferenceDate).ToArray();
    }
    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchGlobalObservationsAsync(
        ObservatoryIndicator indicator, DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        if (indicator.Id != "policyRate") throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, "Unsupported global BIS series.");
        using var response = await _httpClient.GetAsync("D.?lastNObservations=1&format=sdmx-json", cancellationToken);
        if (!response.IsSuccessStatusCode) throw new ExternalProviderException(ProviderDisplayName, response.StatusCode == HttpStatusCode.TooManyRequests ? ExternalProviderErrorCode.RateLimited : ExternalProviderErrorCode.UpstreamUnavailable, $"BIS global HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        return ParseGlobalPolicyRates(document.RootElement, to);
    }

    public static IReadOnlyList<EconomicIndicatorObservation> ParseGlobalPolicyRates(JsonElement root, DateOnly to)
    {
        var data = root.TryGetProperty("data", out var nested) ? nested : root;
        var structure = data.TryGetProperty("structures", out var structures) ? structures[0] : data.GetProperty("structure");
        var dimensions = structure.GetProperty("dimensions");
        var seriesDimensions = dimensions.GetProperty("series").EnumerateArray().ToArray();
        var areaIndex = Array.FindIndex(seriesDimensions, d => d.GetProperty("id").GetString() == "REF_AREA");
        if (areaIndex < 0) throw new JsonException("Missing BIS reference-area dimension.");
        var areas = seriesDimensions[areaIndex].GetProperty("values");
        var times = dimensions.GetProperty("observation")[0].GetProperty("values");
        var result = new List<EconomicIndicatorObservation>();
        var definition = ObservatoryCatalog.Require("policyRate");
        foreach (var series in data.GetProperty("dataSets")[0].GetProperty("series").EnumerateObject())
        {
            var parts = series.Name.Split(':');
            if (parts.Length <= areaIndex || !int.TryParse(parts[areaIndex], out var index) || index < 0 || index >= areas.GetArrayLength()) continue;
            var area = areas[index].GetProperty("id").GetString();
            var countries = ObservatoryCatalog.Countries.Where(c => area == "XM" ? c.EuroArea : c.Iso2 == area && !c.EuroArea).ToArray();
            foreach (var observation in series.Value.GetProperty("observations").EnumerateObject())
            {
                if (!int.TryParse(observation.Name, out var timeIndex) || timeIndex < 0 || timeIndex >= times.GetArrayLength()) continue;
                if (!DateOnly.TryParseExact(times[timeIndex].GetProperty("id").GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) || date > to) continue;
                var raw = observation.Value[0];
                if (!decimal.TryParse(raw.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var value)) continue;
                foreach (var country in countries)
                    result.Add(new(definition.Code(country.Iso3), $"WS_CBPOL:D.{area}", country.Iso2, definition.NamePt, definition.NameEn,
                        definition.Unit, DataGranularity.Daily, "UTC", decimal.Round(value, 8, MidpointRounding.ToEven), date,
                        DateTimeOffset.UtcNow, ProviderDisplayName, "Source: BIS WS_CBPOL. Translation is not an official BIS translation. No endorsement implied."));
            }
        }
        return result;
    }

}
