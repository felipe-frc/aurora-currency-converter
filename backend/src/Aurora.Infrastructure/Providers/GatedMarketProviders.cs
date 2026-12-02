using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Infrastructure.Configuration;
using Microsoft.Extensions.Options;

namespace Aurora.Infrastructure.Providers;

public sealed class CoinGeckoCryptoProvider : IMarketAssetProvider
{
    private const string AttributionText = "Data powered by CoinGecko";
    private readonly HttpClient _httpClient;
    private readonly ProviderOptions _options;
    private readonly IFinancialTelemetry _telemetry;

    public CoinGeckoCryptoProvider(
        HttpClient httpClient,
        IOptions<ProviderOptions> options,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "coingecko";
    public string MarketCategory => "crypto";
    public bool IsEnabled => _options.CoinGecko.Enabled && !string.IsNullOrWhiteSpace(_options.CoinGecko.ApiKey);

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "CoinGecko API",
        MarketCategory,
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.CredentialRequired,
        RequiresApiKey: true,
        AllowsPublicDisplay: true,
        AllowsRedistribution: false,
        LicenseSummary: "CoinGecko Demo Plan (gratuito com atribuição obrigatória) / Planos pagos para redistribuição comercial em escala",
        AttributionText: AttributionText,
        DocumentationUrl: "https://docs.coingecko.com/reference/introduction",
        RateLimitSummary: "Demo: até 30–100 req/min e 10.000 créditos/mês (chave x-cg-demo-api-key)",
        UnavailabilityReason: IsEnabled
            ? null
            : "CoinGecko Demo API key (Providers:CoinGecko:ApiKey) não configurada ou feature flag desabilitada.");

    public async Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols,
        CancellationToken cancellationToken)
    {
        if (!IsEnabled)
        {
            return [];
        }

        var ids = symbols is { Count: > 0 }
            ? string.Join(',', symbols.Select(s => Uri.EscapeDataString(s.Trim().ToLowerInvariant())))
            : "bitcoin,ethereum,solana,binancecoin,ripple,cardano,chainlink,usd-coin";

        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            $"coins/markets?vs_currency=usd&ids={ids}&order=market_cap_desc&per_page=20&page=1&sparkline=false&price_change_percentage=24h");
        request.Headers.Add("x-cg-demo-api-key", _options.CoinGecko.ApiKey);

        var sw = Stopwatch.StartNew();
        using var response = await _httpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException("CoinGecko", ExternalProviderErrorCode.UpstreamUnavailable, $"CoinGecko returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        var ingestedAt = DateTimeOffset.UtcNow;
        var results = new List<MarketAssetSnapshot>();

        if (doc.RootElement.ValueKind == JsonValueKind.Array)
        {
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                var symbol = el.TryGetProperty("symbol", out var sEl) ? sEl.GetString()?.ToUpperInvariant() : null;
                var name = el.TryGetProperty("name", out var nEl) ? nEl.GetString() : null;
                if (string.IsNullOrWhiteSpace(symbol) || string.IsNullOrWhiteSpace(name))
                {
                    continue;
                }

                if (!el.TryGetProperty("current_price", out var pEl) || pEl.ValueKind != JsonValueKind.Number || !pEl.TryGetDecimal(out var price))
                {
                    continue;
                }

                decimal? change = el.TryGetProperty("price_change_24h", out var cEl) && cEl.ValueKind == JsonValueKind.Number && cEl.TryGetDecimal(out var ch) ? ch : null;
                decimal? changePct = el.TryGetProperty("price_change_percentage_24h", out var cpEl) && cpEl.ValueKind == JsonValueKind.Number && cpEl.TryGetDecimal(out var cp) ? cp : null;
                decimal? volume = el.TryGetProperty("total_volume", out var vEl) && vEl.ValueKind == JsonValueKind.Number && vEl.TryGetDecimal(out var vol) ? vol : null;
                decimal? marketCap = el.TryGetProperty("market_cap", out var mcEl) && mcEl.ValueKind == JsonValueKind.Number && mcEl.TryGetDecimal(out var mc) ? mc : null;
                decimal? high = el.TryGetProperty("high_24h", out var hEl) && hEl.ValueKind == JsonValueKind.Number && hEl.TryGetDecimal(out var hi) ? hi : null;
                decimal? low = el.TryGetProperty("low_24h", out var lEl) && lEl.ValueKind == JsonValueKind.Number && lEl.TryGetDecimal(out var lo) ? lo : null;

                var updated = el.TryGetProperty("last_updated", out var uEl) && DateTimeOffset.TryParse(uEl.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var ts)
                    ? ts
                    : ingestedAt;

                results.Add(new MarketAssetSnapshot(
                    new AssetIdentifier(AssetClass.Cryptocurrency, "GLOBAL", symbol),
                    name,
                    MarketCategory,
                    "USD",
                    price,
                    change,
                    changePct,
                    volume,
                    marketCap,
                    null,
                    high,
                    low,
                    price,
                    updated,
                    ingestedAt,
                    DataGranularity.Intraday,
                    ValidityState.Delayed,
                    "CoinGecko",
                    AttributionText));
            }
        }

        sw.Stop();
        _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
        return results;
    }

    public Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketOhlcBar>>([]);
}

public sealed class BrapiEquityProvider : IMarketAssetProvider
{
    private readonly ProviderOptions _options;

    public BrapiEquityProvider(IOptions<ProviderOptions> options)
    {
        _options = options.Value;
    }

    public string ProviderSlug => "brapi";
    public string MarketCategory => "br-equities";
    public bool IsEnabled => _options.Brapi.Enabled && !string.IsNullOrWhiteSpace(_options.Brapi.ApiKey);

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "brapi.dev (B3)",
        MarketCategory,
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.LicenseRestricted,
        RequiresApiKey: true,
        AllowsPublicDisplay: false,
        AllowsRedistribution: false,
        LicenseSummary: "Plano gratuito restrito a testes/MVP; redistribuição e portal público exigem plano comercial e licenciamento B3",
        AttributionText: "Dados B3 via brapi.dev (uso condicionado à licença comercial)",
        DocumentationUrl: "https://brapi.dev/docs",
        RateLimitSummary: "Gratuito: 1 requisição simultânea, 1 ativo/chamada, histórico 3 meses",
        UnavailabilityReason: IsEnabled
            ? null
            : "Módulo indisponível: plano gratuito brapi.dev proíbe redistribuição/exibição pública em produção e exige token autorizado (Providers:Brapi:ApiKey).");

    public Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketAssetSnapshot>>([]);

    public Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketOhlcBar>>([]);
}

public sealed class AlphaVantageEquityProvider : IMarketAssetProvider
{
    private readonly ProviderOptions _options;

    public AlphaVantageEquityProvider(IOptions<ProviderOptions> options)
    {
        _options = options.Value;
    }

    public string ProviderSlug => "alpha-vantage";
    public string MarketCategory => "global-equities";
    public bool IsEnabled => _options.AlphaVantage.Enabled && !string.IsNullOrWhiteSpace(_options.AlphaVantage.ApiKey);

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "Alpha Vantage",
        MarketCategory,
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.LicenseRestricted,
        RequiresApiKey: true,
        AllowsPublicDisplay: false,
        AllowsRedistribution: false,
        LicenseSummary: "Plano gratuito restrito a uso pessoal não-comercial; exibição pública/redistribuição exige licença comercial (Nasdaq/FINRA/SEC)",
        AttributionText: "Market data via Alpha Vantage (commercial redistribution license required)",
        DocumentationUrl: "https://www.alphavantage.co/documentation/",
        RateLimitSummary: "Gratuito: 25 req/dia (uso pessoal)",
        UnavailabilityReason: IsEnabled
            ? null
            : "Módulo indisponível: termos da Alpha Vantage e Twelve Data proíbem exibição pública no plano gratuito sem licença comercial de bolsa.");

    public Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketAssetSnapshot>>([]);

    public Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketOhlcBar>>([]);
}

public sealed class MarketIndicesGatedProvider : IMarketAssetProvider
{
    public string ProviderSlug => "market-indices-licensed";
    public string MarketCategory => "indices";
    public bool IsEnabled => false;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "B3 / S&P / Nasdaq Indices",
        MarketCategory,
        ProviderOperationalState.LicenseRestricted,
        RequiresApiKey: true,
        AllowsPublicDisplay: false,
        AllowsRedistribution: false,
        LicenseSummary: "Índices oficiais (IBOV, S&P 500, Dow Jones, Nasdaq) exigem licenciamento de redistribuição das bolsas/provedores",
        AttributionText: "Licenciamento de índices pendente",
        DocumentationUrl: "https://www.b3.com.br/pt_br/market-data-e-indices/",
        RateLimitSummary: "Requer contrato de market data / provedor autorizado",
        UnavailabilityReason: "Módulo indisponível: cotações públicas de índices (IBOV, S&P 500, Nasdaq) não possuem fonte gratuita com autorização de redistribuição pública.");

    public Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketAssetSnapshot>>([]);

    public Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketOhlcBar>>([]);
}

public sealed class EiaCommodityProvider : ICommodityProvider
{
    private readonly ProviderOptions _options;

    private static readonly IReadOnlyList<CommoditySeriesDescriptor> Catalog =
    [
        new("EIA_WTI_SPOT", "CMDTY:US:WTI_SPOT", "PET.RWTC.D", "Petróleo WTI (Spot EIA)", "WTI Crude Oil Spot (EIA)", "Energy", "USD/barril", "USD", "Spot", DataGranularity.Daily, "EIA", "Source: U.S. Energy Information Administration (EIA)"),
        new("EIA_BRENT_SPOT", "CMDTY:EU:BRENT_SPOT", "PET.RBRTE.D", "Petróleo Brent (Spot EIA)", "Brent Crude Oil Spot (EIA)", "Energy", "USD/barril", "USD", "Spot", DataGranularity.Daily, "EIA", "Source: U.S. Energy Information Administration (EIA)"),
        new("EIA_HENRY_HUB_GAS", "CMDTY:US:HENRY_HUB", "NG.RNGWHHD.D", "Gás Natural Henry Hub (Spot EIA)", "Henry Hub Natural Gas Spot (EIA)", "Energy", "USD/MMBtu", "USD", "Spot", DataGranularity.Daily, "EIA", "Source: U.S. Energy Information Administration (EIA)"),
    ];

    public EiaCommodityProvider(IOptions<ProviderOptions> options)
    {
        _options = options.Value;
    }

    public string ProviderSlug => "eia";
    public bool IsEnabled => _options.Eia.Enabled && !string.IsNullOrWhiteSpace(_options.Eia.ApiKey);
    public IReadOnlyCollection<CommoditySeriesDescriptor> SupportedSeries => Catalog;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "U.S. Energy Information Administration (EIA)",
        "commodities",
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.CredentialRequired,
        RequiresApiKey: true,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "Domínio Público (Governo Federal dos EUA) com atribuição obrigatória e sem uso do logotipo",
        AttributionText: "Source: U.S. Energy Information Administration (EIA)",
        DocumentationUrl: "https://www.eia.gov/opendata/documentation.php",
        RateLimitSummary: "Gratuito com chave de registro (5.000 linhas/requisição)",
        UnavailabilityReason: IsEnabled
            ? null
            : "Séries spot de Petróleo WTI/Brent e Gás Natural via EIA aguardam chave gratuita (Providers:Eia:ApiKey). Séries mensais oficiais IC-Br (BCB) estão ativas.");

    public Task<IReadOnlyList<CommodityObservation>> FetchObservationsAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<CommodityObservation>>([]);
}

public sealed class ProviderGovernanceRegistry : IProviderGovernanceRegistry
{
    private readonly IReadOnlyList<ProviderGovernanceInfo> _providers;

    public ProviderGovernanceRegistry(
        IEnumerable<ICommodityProvider> commodityProviders,
        IEnumerable<IEconomicCalendarProvider> calendarProviders,
        IEnumerable<IMarketAssetProvider> marketProviders)
    {
        var list = new List<ProviderGovernanceInfo>
        {
            new(
                "frankfurter-ecb",
                "ECB / Frankfurter v2",
                "fx",
                ProviderOperationalState.Active,
                false,
                true,
                true,
                "MIT / European Central Bank Reference Rates",
                "Reference rates via Frankfurter / European Central Bank",
                "https://frankfurter.dev/docs",
                "Sem chave; cache em PostgreSQL + Redis",
                null),
            new(
                "bcb-ptax",
                "Banco Central do Brasil — PTAX",
                "fx",
                ProviderOperationalState.Active,
                false,
                true,
                true,
                "ODbL 1.0 — Dados Abertos BCB",
                "Fonte: Banco Central do Brasil — PTAX (Dados Abertos)",
                "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/documentacao",
                "Sem chave; cache em PostgreSQL + Redis",
                null),
            new(
                "bcb-sgs",
                "Banco Central do Brasil — SGS",
                "economics",
                ProviderOperationalState.Active,
                false,
                true,
                true,
                "ODbL 1.0 — Dados Abertos BCB",
                "Fonte: Banco Central do Brasil — SGS (Dados Abertos)",
                "https://dadosabertos.bcb.gov.br",
                "Sem chave; 9 séries oficiais cacheadas em PostgreSQL + Redis",
                null),
            new(
                "world-bank",
                "World Bank Open Data API v2",
                "economics",
                ProviderOperationalState.Active,
                false,
                true,
                true,
                "CC BY 4.0 (com termos de resolução de disputas do Banco Mundial)",
                "Source: World Bank Open Data (CC BY 4.0)",
                "https://datahelpdesk.worldbank.org/knowledgebase/articles/889392",
                "Sem chave; séries macro internacionais (EUA/Zona do Euro)",
                null),
        };

        list.AddRange(commodityProviders.Select(p => p.GovernanceInfo));
        list.AddRange(calendarProviders.Select(p => p.GovernanceInfo));
        list.AddRange(marketProviders.Select(p => p.GovernanceInfo));

        _providers = list;
    }

    public IReadOnlyList<ProviderGovernanceInfo> GetAllProviders() => _providers;
}
