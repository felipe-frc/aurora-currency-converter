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

public sealed class EiaCommodityProvider : ICommodityProvider
{
    private const string AttributionText = "Source: U.S. Energy Information Administration (EIA)";
    private const string ProviderDisplayName = "EIA Open Data v2";

    private sealed record EiaMapping(
        CommoditySeriesDescriptor Descriptor,
        string RoutePath,
        string FrequencyParam,
        string FacetKey,
        string FacetValue);

    private static readonly IReadOnlyList<EiaMapping> Mappings =
    [
        new(
            new("EIA_WTI_SPOT", "CMDTY:US:WTI_SPOT", "RWTC", "Petróleo WTI (Spot EIA)", "WTI Crude Oil Spot (EIA)", "Energy", "USD/barril", "USD", "Spot", DataGranularity.Daily, ProviderDisplayName, AttributionText),
            "petroleum/pri/spt/data/",
            "daily",
            "series",
            "RWTC"),
        new(
            new("EIA_BRENT_SPOT", "CMDTY:EU:BRENT_SPOT", "RBRTE", "Petróleo Brent (Spot EIA)", "Brent Crude Oil Spot (EIA)", "Energy", "USD/barril", "USD", "Spot", DataGranularity.Daily, ProviderDisplayName, AttributionText),
            "petroleum/pri/spt/data/",
            "daily",
            "series",
            "RBRTE"),
        new(
            new("EIA_HENRY_HUB_GAS", "CMDTY:US:HENRY_HUB", "RNGWHHD", "Gás Natural Henry Hub (Spot EIA)", "Henry Hub Natural Gas Spot (EIA)", "Energy", "USD/MMBtu", "USD", "Spot", DataGranularity.Daily, ProviderDisplayName, AttributionText),
            "natural-gas/pri/fut/data/",
            "daily",
            "series",
            "RNGWHHD"),
        new(
            new("EIA_US_CRUDE_STOCKS", "CMDTY:US:CRUDE_STOCKS", "WCRSTUS1", "Estoques Comerciais de Petróleo EUA (EIA)", "US Commercial Crude Oil Stocks (EIA)", "Energy", "mil barris", "INDEX", "ReferenceIndex", DataGranularity.Daily, ProviderDisplayName, AttributionText),
            "petroleum/stoc/wstk/data/",
            "weekly",
            "series",
            "WCRSTUS1"),
    ];

    private readonly HttpClient _httpClient;
    private readonly ProviderOptions _options;
    private readonly IFinancialTelemetry _telemetry;

    public EiaCommodityProvider(
        HttpClient httpClient,
        IOptions<ProviderOptions> options,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "eia";
    public bool IsEnabled => _options.Eia.IsOperational;
    public IReadOnlyCollection<CommoditySeriesDescriptor> SupportedSeries => Mappings.Select(m => m.Descriptor).ToArray();

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        ProviderDisplayName,
        "commodities",
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.CredentialRequired,
        RequiresApiKey: true,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "Domínio Público (Governo Federal dos EUA) com atribuição obrigatória sem uso do logotipo",
        AttributionText: AttributionText,
        DocumentationUrl: "https://www.eia.gov/opendata/documentation.php",
        RateLimitSummary: "Gratuito com chave registrada (até 5.000 linhas/requisição)",
        UnavailabilityReason: IsEnabled
            ? null
            : "Chave EIA v2 ausente ou inválida (Providers:Eia:ApiKey). Regrave com scripts/Save-AuroraSecret.ps1 -Provider EIA.");

    public async Task<IReadOnlyList<CommodityObservation>> FetchObservationsAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        if (!IsEnabled)
        {
            return [];
        }

        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.CommodityCode, commodityCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported EIA series: {commodityCode}");

        var apiKey = _options.Eia.ApiKey!.Trim();
        var url =
            $"{mapping.RoutePath}?api_key={Uri.EscapeDataString(apiKey)}&frequency={mapping.FrequencyParam}&data[0]=value&facets[{mapping.FacetKey}][]={Uri.EscapeDataString(mapping.FacetValue)}&start={fromDate:yyyy-MM-dd}&end={toDate:yyyy-MM-dd}&sort[0][column]=period&sort[0][direction]=asc&length=1000";

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync(url, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                var code = response.StatusCode == HttpStatusCode.TooManyRequests
                    ? ExternalProviderErrorCode.RateLimited
                    : ExternalProviderErrorCode.UpstreamUnavailable;
                throw new ExternalProviderException(ProviderDisplayName, code, $"EIA API returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!doc.RootElement.TryGetProperty("response", out var respEl) ||
                !respEl.TryGetProperty("data", out var dataEl) ||
                dataEl.ValueKind != JsonValueKind.Array)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var ingestedAt = DateTimeOffset.UtcNow;
            var d = mapping.Descriptor;
            var observations = new List<CommodityObservation>();

            foreach (var row in dataEl.EnumerateArray())
            {
                if (!row.TryGetProperty("period", out var pEl) || !row.TryGetProperty("value", out var vEl))
                {
                    continue;
                }

                var rawDate = pEl.GetString();
                if (string.IsNullOrWhiteSpace(rawDate) ||
                    !DateOnly.TryParseExact(rawDate.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var refDate))
                {
                    continue;
                }

                decimal numericVal;
                if (vEl.ValueKind == JsonValueKind.Number && vEl.TryGetDecimal(out var decNum))
                {
                    numericVal = decNum;
                }
                else if (vEl.ValueKind == JsonValueKind.String &&
                         decimal.TryParse(vEl.GetString()?.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var decStr))
                {
                    numericVal = decStr;
                }
                else
                {
                    continue;
                }

                observations.Add(new CommodityObservation(
                    d.CommodityCode,
                    d.CanonicalId,
                    d.NamePtBr,
                    d.NameEnUs,
                    d.Category,
                    d.Unit,
                    d.Currency,
                    d.PriceType,
                    d.Frequency,
                    numericVal,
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
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "EIA API request failed.", null, ex);
        }
    }
}
