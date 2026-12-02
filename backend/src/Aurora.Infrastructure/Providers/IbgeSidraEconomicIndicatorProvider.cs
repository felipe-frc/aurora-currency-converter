using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

/// <summary>
/// Official IBGE SIDRA REST API provider for Brazilian Quarterly National Accounts (Table 5932 — GDP).
/// </summary>
public sealed class IbgeSidraEconomicIndicatorProvider : IEconomicIndicatorProvider
{
    private const string AttributionText = "Fonte: IBGE — SIDRA / Contas Nacionais Trimestrais (Dados Abertos)";
    private const string ProviderDisplayName = "IBGE SIDRA";
    private const string TimeZoneSp = "America/Sao_Paulo";

    private sealed record SidraMapping(
        EconomicSeriesDescriptor Descriptor,
        string TableCode,
        string VariableCode,
        string ClassificationFilter);

    private static readonly IReadOnlyList<SidraMapping> Mappings =
    [
        new(
            new("BR_IBGE_GDP_QOQ", "SIDRA:5932:6564:90707", "BR", "PIB Brasil — Variação Trimestral (IBGE SIDRA)", "Brazil Real GDP Growth QoQ (IBGE SIDRA)", "% trimestral", DataGranularity.Quarterly, TimeZoneSp, ProviderDisplayName, AttributionText),
            "5932", "6564", "c11255/90707"),
        new(
            new("BR_IBGE_GDP_4Q", "SIDRA:5932:6562:90707", "BR", "PIB Brasil — Acumulado em 4 Trimestres (IBGE SIDRA)", "Brazil Real GDP 4-Quarter Accumulated (IBGE SIDRA)", "% em 4 trimestres", DataGranularity.Quarterly, TimeZoneSp, ProviderDisplayName, AttributionText),
            "5932", "6562", "c11255/90707"),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public IbgeSidraEconomicIndicatorProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "ibge-sidra";
    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries => Mappings.Select(m => m.Descriptor).ToArray();

    public async Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.IndicatorCode, indicatorCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported IBGE SIDRA indicator: {indicatorCode}");

        var relativePath = $"values/t/{mapping.TableCode}/n1/all/v/{mapping.VariableCode}/{mapping.ClassificationFilter}/p/last%2016";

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
                throw new ExternalProviderException(ProviderDisplayName, code, $"IBGE SIDRA returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

            var results = ParseSidraPayload(doc.RootElement, mapping.Descriptor);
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
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "IBGE SIDRA request failed.", null, ex);
        }
    }

    public static IReadOnlyList<EconomicIndicatorObservation> ParseSidraPayload(
        JsonElement root,
        EconomicSeriesDescriptor descriptor)
    {
        if (root.ValueKind != JsonValueKind.Array || root.GetArrayLength() < 2)
        {
            return [];
        }

        // First element in SIDRA JSON is the header row; identify which D*C column holds "Trimestre (Código)"
        var periodCodeKey = "D4C";
        var header = root[0];
        if (header.ValueKind == JsonValueKind.Object)
        {
            foreach (var prop in header.EnumerateObject())
            {
                if (prop.Name.EndsWith('C') &&
                    prop.Value.ValueKind == JsonValueKind.String &&
                    (prop.Value.GetString()?.Contains("Trimestre", StringComparison.OrdinalIgnoreCase) ?? false))
                {
                    periodCodeKey = prop.Name;
                    break;
                }
            }
        }

        var ingestedAt = DateTimeOffset.UtcNow;
        var results = new List<EconomicIndicatorObservation>();

        for (var i = 1; i < root.GetArrayLength(); i++)
        {
            var row = root[i];
            var periodRaw = row.TryGetProperty(periodCodeKey, out var pEl) ? pEl.GetString() : null;
            var valRaw = row.TryGetProperty("V", out var vEl) ? vEl.GetString() : null;

            if (string.IsNullOrWhiteSpace(periodRaw) ||
                string.IsNullOrWhiteSpace(valRaw) ||
                !TryParseSidraQuarter(periodRaw, out var refDate) ||
                !decimal.TryParse(valRaw.Trim().Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var numVal))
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
                decimal.Round(numVal, 6, MidpointRounding.ToEven),
                refDate,
                ingestedAt,
                descriptor.Provider,
                descriptor.Attribution));
        }

        return results.OrderBy(o => o.ReferenceDate).ToArray();
    }

    public static bool TryParseSidraQuarter(string raw, out DateOnly date)
    {
        date = default;
        var trimmed = raw.Trim();
        if (trimmed.Length == 6 &&
            int.TryParse(trimmed[..4], NumberStyles.None, CultureInfo.InvariantCulture, out var year) &&
            int.TryParse(trimmed[4..], NumberStyles.None, CultureInfo.InvariantCulture, out var quarter) &&
            year is >= 1990 and <= 2100 &&
            quarter is >= 1 and <= 4)
        {
            var endMonth = quarter * 3;
            date = new DateOnly(year, endMonth, DateTime.DaysInMonth(year, endMonth));
            return true;
        }

        return false;
    }
}
