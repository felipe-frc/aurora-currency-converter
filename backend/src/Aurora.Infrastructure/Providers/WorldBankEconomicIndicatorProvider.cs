using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Application.Observatory;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

public sealed class WorldBankEconomicIndicatorProvider : IEconomicIndicatorProvider, IGlobalEconomicProvider
{
    private const string AttributionText = "Source: World Bank Open Data (CC BY 4.0)";
    private const string ProviderDisplayName = "WorldBank";
    private const string TimeZoneUtc = "UTC";

    private sealed record WorldBankMapping(
        EconomicSeriesDescriptor Descriptor,
        string CountryIso3,
        string IndicatorId);

    private static readonly IReadOnlyList<WorldBankMapping> Mappings =
    [
        new(
            new("US_CPI_ANNUAL", "FP.CPI.TOTL.ZG", "US", "Inflação EUA (CPI Anual)", "US Inflation (Annual CPI)", "% a.a.", DataGranularity.Historical, TimeZoneUtc, ProviderDisplayName, AttributionText),
            "USA",
            "FP.CPI.TOTL.ZG"),
        new(
            new("US_GDP_GROWTH_ANNUAL", "NY.GDP.MKTP.KD.ZG", "US", "PIB EUA (Crescimento Anual)", "US Annual GDP Growth", "% a.a.", DataGranularity.Historical, TimeZoneUtc, ProviderDisplayName, AttributionText),
            "USA",
            "NY.GDP.MKTP.KD.ZG"),
        new(
            new("US_UNEMPLOYMENT_ANNUAL", "SL.UEM.TOTL.ZS", "US", "Desemprego EUA (Anual)", "US Unemployment Rate (Annual)", "%", DataGranularity.Historical, TimeZoneUtc, ProviderDisplayName, AttributionText),
            "USA",
            "SL.UEM.TOTL.ZS"),
        new(
            new("EU_CPI_ANNUAL", "FP.CPI.TOTL.ZG", "EU", "Inflação Zona do Euro (Anual)", "Euro Area Inflation (Annual CPI)", "% a.a.", DataGranularity.Historical, TimeZoneUtc, ProviderDisplayName, AttributionText),
            "EMU",
            "FP.CPI.TOTL.ZG"),
        new(
            new("EU_GDP_GROWTH_ANNUAL", "NY.GDP.MKTP.KD.ZG", "EU", "PIB Zona do Euro (Crescimento Anual)", "Euro Area Annual GDP Growth", "% a.a.", DataGranularity.Historical, TimeZoneUtc, ProviderDisplayName, AttributionText),
            "EMU",
            "NY.GDP.MKTP.KD.ZG"),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public WorldBankEconomicIndicatorProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "world-bank";

    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries =>
        Mappings.Select(m => m.Descriptor).ToArray();

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported World Bank indicator: {indicatorCode}");

        var startYear = Math.Min(fromDate.Year, toDate.Year - 1);
        var endYear = toDate.Year;
        var relativePath =
            $"country/{Uri.EscapeDataString(mapping.CountryIso3)}/indicator/{Uri.EscapeDataString(mapping.IndicatorId)}?format=json&date={startYear}:{endYear}&per_page=50";

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(relativePath, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                var code = response.StatusCode == HttpStatusCode.TooManyRequests
                    ? ExternalProviderErrorCode.RateLimited
                    : ExternalProviderErrorCode.UpstreamUnavailable;
                throw new ExternalProviderException(ProviderDisplayName, code, $"World Bank API returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() < 2)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var dataArray = doc.RootElement[1];
            if (dataArray.ValueKind != JsonValueKind.Array)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var ingestedAt = DateTimeOffset.UtcNow;
            var observations = new List<EconomicIndicatorObservation>();
            foreach (var item in dataArray.EnumerateArray())
            {
                if (!item.TryGetProperty("date", out var dateEl) ||
                    !item.TryGetProperty("value", out var valueEl) ||
                    valueEl.ValueKind != JsonValueKind.Number)
                {
                    continue;
                }

                var rawYear = dateEl.GetString();
                if (!int.TryParse(rawYear, NumberStyles.None, CultureInfo.InvariantCulture, out var year) ||
                    year < 1960 || year > 2100)
                {
                    continue;
                }

                if (!valueEl.TryGetDecimal(out var numericVal))
                {
                    continue;
                }

                var refDate = new DateOnly(year, 12, 31);
                var d = mapping.Descriptor;
                observations.Add(new EconomicIndicatorObservation(
                    d.IndicatorCode,
                    d.SourceSeriesCode,
                    d.CountryCode,
                    d.NamePtBr,
                    d.NameEnUs,
                    d.Unit,
                    d.Frequency,
                    d.TimeZoneId,
                    decimal.Round(numericVal, 6, MidpointRounding.ToEven),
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
        catch (JsonException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "invalid_json", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.InvalidPayload, "World Bank API returned invalid JSON.", null, ex);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "timeout", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.Timeout, "World Bank API request timed out.", null, ex);
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "network_error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "World Bank API could not be reached.", null, ex);
        }
    }
    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchGlobalObservationsAsync(
        ObservatoryIndicator indicator, DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        if (indicator.ProviderSlug != ProviderSlug || !ObservatoryCatalog.Metadata.GetProperty("indicators").EnumerateArray()
            .Any(m => m.GetProperty("code").GetString() == indicator.SourceCode && m.GetProperty("license").GetString() == "CC BY-4.0"))
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, "Unvalidated World Bank observatory series.");
        var countries = ObservatoryCatalog.Countries.Where(c => c.WorldBank).ToDictionary(c => c.Iso3);
        var rows = new List<EconomicIndicatorObservation>();
        var mostRecent = indicator.Id == "gdp" ? 12 : 1;
        var pages = 1;
        var watch = Stopwatch.StartNew();
        try
        {
            for (var page = 1; page <= pages; page++)
            {
                using var response = await _httpClient.GetAsync($"country/all/indicator/{indicator.SourceCode}?format=json&source=2&mrnev={mostRecent}&per_page=5000&page={page}", cancellationToken);
                if (!response.IsSuccessStatusCode) throw new ExternalProviderException(ProviderDisplayName, response.StatusCode == HttpStatusCode.TooManyRequests ? ExternalProviderErrorCode.RateLimited : ExternalProviderErrorCode.UpstreamUnavailable, $"World Bank global HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
                await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
                using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
                var root = document.RootElement;
                if (root.ValueKind != JsonValueKind.Array || root.GetArrayLength() != 2 || root[1].ValueKind != JsonValueKind.Array)
                    throw new JsonException("World Bank returned an invalid global response.");
                pages = root[0].GetProperty("pages").GetInt32();
                if (pages is < 1 or > 20) throw new JsonException("Unexpected World Bank pagination.");
                foreach (var item in root[1].EnumerateArray())
                {
                    if (!item.TryGetProperty("countryiso3code", out var iso) || !countries.TryGetValue(iso.GetString() ?? "", out var country)
                        || !item.TryGetProperty("value", out var raw) || raw.ValueKind != JsonValueKind.Number || !raw.TryGetDecimal(out var value)
                        || !int.TryParse(item.GetProperty("date").GetString(), out var year) || year is < 1960 or > 2100) continue;
                    var date = new DateOnly(year, 12, 31);
                    if (date > to) continue;
                    var rawStatus = item.TryGetProperty("obs_status", out var status) ? status.GetString() : null;
                    rows.Add(new(indicator.Code(country.Iso3), indicator.SourceCode, country.Iso2,
                        indicator.NamePt, indicator.NameEn, indicator.Unit, DataGranularity.Annual, "UTC",
                        decimal.Round(value, 8, MidpointRounding.ToEven), date, DateTimeOffset.UtcNow, ProviderDisplayName, AttributionText)
                        { ObservationStatus = rawStatus });
                }
            }
            _telemetry.RecordProviderCall(ProviderSlug, "global_ok", watch.Elapsed.TotalMilliseconds);
            return rows;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _telemetry.RecordProviderCall(ProviderSlug, "global_error", watch.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "World Bank global batch unavailable.", null, ex);
        }
    }

}
