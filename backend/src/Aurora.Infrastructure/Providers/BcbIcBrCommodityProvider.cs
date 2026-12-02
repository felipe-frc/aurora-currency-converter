using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

public sealed class BcbIcBrCommodityProvider : ICommodityProvider
{
    private const string AttributionText = "Fonte: Banco Central do Brasil — Índice de Commodities Brasil (IC-Br / SGS Dados Abertos)";
    private const string ProviderDisplayName = "BCB/SGS IC-Br";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static readonly IReadOnlyList<CommoditySeriesDescriptor> Catalog =
    [
        new("ICBR_TOTAL", "CMDTY:BR:ICBR_TOTAL", "27574", "Índice de Commodities Brasil (IC-Br Total)", "Brazil Commodity Index (IC-Br Total)", "Composite", "Pontos (Base Dez/2005=100, cesta em BRL)", "INDEX", "ReferenceIndex", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
        new("ICBR_AGRO", "CMDTY:BR:ICBR_AGRO", "27575", "IC-Br Agropecuária (Soja, Milho, Café, Boi, Algodão)", "IC-Br Agriculture (Soy, Corn, Coffee, Cattle, Cotton)", "Agriculture", "Pontos (Base Dez/2005=100, cesta em BRL)", "INDEX", "ReferenceIndex", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
        new("ICBR_METAL", "CMDTY:BR:ICBR_METAL", "27576", "IC-Br Metais (Ouro, Minério de Ferro, Cobre, Alumínio)", "IC-Br Metals (Gold, Iron Ore, Copper, Aluminum)", "Metals", "Pontos (Base Dez/2005=100, cesta em BRL)", "INDEX", "ReferenceIndex", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
        new("ICBR_ENERGY", "CMDTY:BR:ICBR_ENERGY", "27577", "IC-Br Energia (Petróleo Brent, Gás Natural, Carvão)", "IC-Br Energy (Brent Oil, Natural Gas, Coal)", "Energy", "Pontos (Base Dez/2005=100, cesta em BRL)", "INDEX", "ReferenceIndex", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public BcbIcBrCommodityProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "bcb-icbr";
    public bool IsEnabled => true;
    public IReadOnlyCollection<CommoditySeriesDescriptor> SupportedSeries => Catalog;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        ProviderDisplayName,
        "commodities",
        ProviderOperationalState.Active,
        RequiresApiKey: false,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "ODbL 1.0 — Dados Abertos do Banco Central do Brasil",
        AttributionText: AttributionText,
        DocumentationUrl: "https://dadosabertos.bcb.gov.br",
        RateLimitSummary: "Uso responsável com cache de 6h em PostgreSQL/Redis",
        UnavailabilityReason: null);

    public async Task<IReadOnlyList<CommodityObservation>> FetchObservationsAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var descriptor = Catalog.FirstOrDefault(c => string.Equals(c.CommodityCode, commodityCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported BCB IC-Br series: {commodityCode}");

        var relativePath =
            $"dados/serie/bcdata.sgs.{Uri.EscapeDataString(descriptor.SourceSeriesCode)}/dados?formato=json&dataInicial={fromDate:dd/MM/yyyy}&dataFinal={toDate:dd/MM/yyyy}";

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
                throw new ExternalProviderException(ProviderDisplayName, code, $"BCB IC-Br returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            var points = await JsonSerializer.DeserializeAsync<List<SgsPointDto>>(stream, JsonOptions, cancellationToken);
            if (points is null || points.Count == 0)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var ingestedAt = DateTimeOffset.UtcNow;
            var observations = new List<CommodityObservation>(points.Count);
            foreach (var p in points)
            {
                if (string.IsNullOrWhiteSpace(p.Data) ||
                    string.IsNullOrWhiteSpace(p.Valor) ||
                    !DateOnly.TryParseExact(p.Data.Trim(), "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var refDate) ||
                    !decimal.TryParse(p.Valor.Trim().Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var numericVal))
                {
                    continue;
                }

                observations.Add(new CommodityObservation(
                    descriptor.CommodityCode,
                    descriptor.CanonicalId,
                    descriptor.NamePtBr,
                    descriptor.NameEnUs,
                    descriptor.Category,
                    descriptor.Unit,
                    descriptor.Currency,
                    descriptor.PriceType,
                    descriptor.Frequency,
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
        catch (JsonException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "invalid_json", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.InvalidPayload, "BCB IC-Br returned invalid JSON.", null, ex);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "timeout", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.Timeout, "BCB IC-Br request timed out.", null, ex);
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "network_error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "BCB IC-Br could not be reached.", null, ex);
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
