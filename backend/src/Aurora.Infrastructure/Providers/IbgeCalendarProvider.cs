using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Aurora.Application.Abstractions;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

public sealed class IbgeCalendarProvider : IEconomicCalendarProvider
{
    private const string ProviderDisplayName = "IBGE Serviço de Dados";
    private const string TimeZoneIdSp = "America/Sao_Paulo";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly TimeZoneInfo SaoPauloTz = ResolveSaoPauloTimeZone();

    private readonly HttpClient _httpClient;
    private readonly IFinancialTelemetry _telemetry;

    public IbgeCalendarProvider(HttpClient httpClient, IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "ibge-calendar";
    public bool IsEnabled => true;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        ProviderDisplayName,
        "calendar",
        ProviderOperationalState.Active,
        RequiresApiKey: false,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "Dados Abertos do Governo Federal (Decreto nº 8.777/2016)",
        AttributionText: "Fonte: IBGE — Serviço de Dados (Calendário Oficial de Divulgações)",
        DocumentationUrl: "https://servicodados.ibge.gov.br/api/docs/calendario",
        RateLimitSummary: "API pública aberta com cache de 2h em PostgreSQL/Redis",
        UnavailabilityReason: null);

    public async Task<IReadOnlyList<EconomicCalendarEvent>> FetchEventsAsync(
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var relativePath = $"calendario/?de={fromDate:yyyy-MM-dd}&ate={toDate:yyyy-MM-dd}&qtd=100";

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
                throw new ExternalProviderException(ProviderDisplayName, code, $"IBGE Calendar API returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            var payload = await JsonSerializer.DeserializeAsync<IbgeCalendarResponseDto>(stream, JsonOptions, cancellationToken);
            if (payload?.Items is null || payload.Items.Count == 0)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var ingestedAt = DateTimeOffset.UtcNow;
            var results = new List<EconomicCalendarEvent>(payload.Items.Count);
            foreach (var item in payload.Items)
            {
                if (string.IsNullOrWhiteSpace(item.Titulo) || string.IsNullOrWhiteSpace(item.DataDivulgacao))
                {
                    continue;
                }

                if (!DateTime.TryParseExact(
                        item.DataDivulgacao.Trim(),
                        ["dd/MM/yyyy HH:mm:ss", "dd/MM/yyyy HH:mm", "dd/MM/yyyy"],
                        CultureInfo.InvariantCulture,
                        DateTimeStyles.None,
                        out var localDateTime))
                {
                    continue;
                }

                var unspecified = DateTime.SpecifyKind(localDateTime, DateTimeKind.Unspecified);
                var offset = SaoPauloTz.GetUtcOffset(unspecified);
                var scheduledUtc = new DateTimeOffset(unspecified, offset).ToUniversalTime();

                var title = item.Titulo.Trim();
                var category = ClassifyEventCategory(title);
                if (category is null)
                {
                    continue;
                }

                var externalId = item.Id.HasValue
                    ? $"ibge:{item.Id.Value}"
                    : $"ibge:{scheduledUtc:yyyyMMddHHmm}:{title.GetHashCode(StringComparison.Ordinal)}";

                results.Add(new EconomicCalendarEvent(
                    externalId,
                    title,
                    "BR",
                    category,
                    scheduledUtc,
                    TimeZoneIdSp,
                    ActualValue: null,
                    PreviousValue: null,
                    ForecastValue: null,
                    Unit: null,
                    SourceName: ProviderDisplayName,
                    SourceUrl: "https://www.ibge.gov.br/calendario-indicadores-novoportal.html",
                    IngestedAtUtc: ingestedAt));
            }

            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
            return results;
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (JsonException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "invalid_json", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.InvalidPayload, "IBGE Calendar API returned invalid JSON.", null, ex);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "timeout", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.Timeout, "IBGE Calendar API request timed out.", null, ex);
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "network_error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "IBGE Calendar API could not be reached.", null, ex);
        }
    }

    private static string? ClassifyEventCategory(string title)
    {
        var lower = title.ToLowerInvariant();
        if (lower.Contains("ipca") || lower.Contains("inpc") || lower.Contains("preços ao consumidor") || lower.Contains("inflação") || lower.Contains("ipp"))
        {
            return "Inflation";
        }

        if (lower.Contains("pib") || lower.Contains("contas nacionais") || lower.Contains("contas regionais"))
        {
            return "GDP";
        }

        if (lower.Contains("pnad") || lower.Contains("desocupação") || lower.Contains("emprego"))
        {
            return "Labor";
        }

        if (lower.Contains("pesquisa industrial") || lower.Contains("produção industrial") || lower.Contains("pim"))
        {
            return "Industry";
        }

        if (lower.Contains("pesquisa mensal de comércio") || lower.Contains("pesquisa mensal de serviços") || lower.Contains("pmc") || lower.Contains("pms") || lower.Contains("varejo"))
        {
            return "Retail & Services";
        }

        // Exclude non-macroeconomic statistical surveys so the economic calendar stays focused and accurate
        return null;
    }

    private static TimeZoneInfo ResolveSaoPauloTimeZone()
    {
        foreach (var id in new[] { "America/Sao_Paulo", "E. South America Standard Time" })
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(id);
            }
            catch (TimeZoneNotFoundException)
            {
            }
            catch (InvalidTimeZoneException)
            {
            }
        }

        return TimeZoneInfo.CreateCustomTimeZone("BRT", TimeSpan.FromHours(-3), "Brasilia Time", "Brasilia Time");
    }

    private sealed class IbgeCalendarResponseDto
    {
        [JsonPropertyName("items")]
        public List<IbgeCalendarItemDto>? Items { get; set; }
    }

    private sealed class IbgeCalendarItemDto
    {
        [JsonPropertyName("id")]
        public long? Id { get; set; }

        [JsonPropertyName("titulo")]
        public string? Titulo { get; set; }

        [JsonPropertyName("data_divulgacao")]
        public string? DataDivulgacao { get; set; }

        [JsonPropertyName("tipo")]
        public string? Tipo { get; set; }
    }
}
