using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

public sealed class EcbEconomicIndicatorProvider : IEconomicIndicatorProvider
{
    private const string AttributionText = "Source: European Central Bank (ECB Data Portal — Open Data)";
    private const string ProviderDisplayName = "ECB Data Portal";
    private const string TimeZoneEu = "Europe/Berlin";

    private sealed record EcbMapping(
        EconomicSeriesDescriptor Descriptor,
        string FlowAndKey);

    private static readonly IReadOnlyList<EcbMapping> Mappings =
    [
        new(
            new("EU_ECB_MRO_RATE", "ECB_MRR_FR", "EU", "Taxa Básica BCE (Main Refinancing Rate)", "ECB Main Refinancing Operations Rate", "% a.a.", DataGranularity.Daily, TimeZoneEu, ProviderDisplayName, AttributionText),
            "FM/B.U2.EUR.4F.KR.MRR_FR.LEV"),
        new(
            new("EU_ECB_DFR_RATE", "ECB_DFR", "EU", "Taxa de Depósito BCE (Deposit Facility Rate)", "ECB Deposit Facility Rate", "% a.a.", DataGranularity.Daily, TimeZoneEu, ProviderDisplayName, AttributionText),
            "FM/B.U2.EUR.4F.KR.DFR.LEV"),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public EcbEconomicIndicatorProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "ecb-data";
    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries => Mappings.Select(m => m.Descriptor).ToArray();

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported ECB series: {indicatorCode}");

        var relativePath =
            $"{mapping.FlowAndKey}?startPeriod={fromDate:yyyy-MM-dd}&endPeriod={toDate:yyyy-MM-dd}&format=jsondata";

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(relativePath, cancellationToken);
            if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.NoContent)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, $"ECB Data API returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            var payload = await response.Content.ReadAsStringAsync(cancellationToken);
            if (string.IsNullOrWhiteSpace(payload))
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            using var doc = JsonDocument.Parse(payload);

            var dataSets = doc.RootElement.GetProperty("dataSets");
            var structure = doc.RootElement.GetProperty("structure");
            var timeValues = structure.GetProperty("dimensions").GetProperty("observation")[0].GetProperty("values");

            var dates = new List<DateOnly>();
            foreach (var tv in timeValues.EnumerateArray())
            {
                var id = tv.GetProperty("id").GetString();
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
            var d = mapping.Descriptor;
            var results = new List<EconomicIndicatorObservation>();

            if (dataSets.GetArrayLength() > 0 && dataSets[0].TryGetProperty("series", out var seriesObj))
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

                        if (obsProp.Value.ValueKind == JsonValueKind.Array &&
                            obsProp.Value.GetArrayLength() > 0 &&
                            obsProp.Value[0].ValueKind == JsonValueKind.Number &&
                            obsProp.Value[0].TryGetDecimal(out var numericVal))
                        {
                            results.Add(new EconomicIndicatorObservation(
                                d.IndicatorCode,
                                d.SourceSeriesCode,
                                d.CountryCode,
                                d.NamePtBr,
                                d.NameEnUs,
                                d.Unit,
                                d.Frequency,
                                d.TimeZoneId,
                                numericVal,
                                dates[idx],
                                ingestedAt,
                                d.Provider,
                                d.Attribution));
                        }
                    }

                    break;
                }
            }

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
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "ECB Data API request failed.", null, ex);
        }
    }
}
