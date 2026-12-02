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
    private const string AttributionText = "Data powered by CoinGecko (Demo API)";
    private static int _monthlyCallsUsed;
    private static int _budgetMonth = DateTime.UtcNow.Month;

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
    public bool IsEnabled => _options.CoinGecko.IsOperational;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "CoinGecko Demo API",
        MarketCategory,
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.CredentialRequired,
        RequiresApiKey: true,
        AllowsPublicDisplay: true,
        AllowsRedistribution: false,
        LicenseSummary: "CoinGecko Demo Plan (gratuito com atribuição obrigatória; uso educacional/prototipagem; redistribuição comercial requer plano pago)",
        AttributionText: AttributionText,
        DocumentationUrl: "https://docs.coingecko.com/reference/introduction",
        RateLimitSummary: $"Demo: até 100 req/min e orçamento controlado de {_options.CoinGeckoMonthlyCreditBudget:N0}/10.000 créditos/mês",
        UnavailabilityReason: IsEnabled
            ? null
            : "Chave CoinGecko Demo ausente ou inválida (Providers:CoinGecko:ApiKey). Regrave com scripts/Save-AuroraSecret.ps1 -Provider CoinGecko.");

    private void ReserveMonthlyCredit()
    {
        var currentMonth = DateTime.UtcNow.Month;
        if (Interlocked.Exchange(ref _budgetMonth, currentMonth) != currentMonth)
        {
            Interlocked.Exchange(ref _monthlyCallsUsed, 0);
        }

        var used = Interlocked.Increment(ref _monthlyCallsUsed);
        if (used > _options.CoinGeckoMonthlyCreditBudget)
        {
            throw new ExternalProviderException(
                "CoinGecko",
                ExternalProviderErrorCode.RateLimited,
                "Monthly CoinGecko Demo API credit budget reached.");
        }
    }

    public async Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols,
        CancellationToken cancellationToken)
    {
        if (!IsEnabled)
        {
            return [];
        }

        ReserveMonthlyCredit();

        var ids = symbols is { Count: > 0 }
            ? string.Join(',', symbols.Select(s => Uri.EscapeDataString(s.Trim().ToLowerInvariant())))
            : "bitcoin,ethereum,solana,binancecoin,ripple,cardano,chainlink,usd-coin,polkadot,avalanche-2";

        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            $"coins/markets?vs_currency=usd&ids={ids}&order=market_cap_desc&per_page=25&page=1&sparkline=false&price_change_percentage=24h");
        request.Headers.Add("x-cg-demo-api-key", _options.CoinGecko.ApiKey!.Trim());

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
    public bool IsEnabled => _options.Brapi.IsOperational;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "brapi.dev (B3)",
        MarketCategory,
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.LicenseRestricted,
        RequiresApiKey: true,
        AllowsPublicDisplay: false,
        AllowsRedistribution: false,
        LicenseSummary: "Plano gratuito restrito a testes/MVP; visualização pública de ações B3 atendida por TradingView Widgets + CVM Dados Abertos",
        AttributionText: "Visualização pública via TradingView Widgets; cadastro corporativo via CVM Dados Abertos",
        DocumentationUrl: "https://brapi.dev/docs",
        RateLimitSummary: "Gratuito: 1 requisição simultânea, 1 ativo/chamada",
        UnavailabilityReason: IsEnabled
            ? null
            : "Feed REST de cotações B3 requer licença comercial. Utilize os widgets oficiais do TradingView e o cadastro oficial da CVM disponíveis nesta página.");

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
    public bool IsEnabled => _options.AlphaVantage.IsOperational;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "Alpha Vantage",
        MarketCategory,
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.LicenseRestricted,
        RequiresApiKey: true,
        AllowsPublicDisplay: false,
        AllowsRedistribution: false,
        LicenseSummary: "Plano gratuito restrito a uso pessoal; visualização pública atendida por TradingView Widgets + fundamentos XBRL da SEC EDGAR",
        AttributionText: "Visualização pública via TradingView Widgets; fundamentos via SEC EDGAR",
        DocumentationUrl: "https://www.alphavantage.co/documentation/",
        RateLimitSummary: "Gratuito: 25 req/dia (uso pessoal)",
        UnavailabilityReason: IsEnabled
            ? null
            : "Feed REST de ações globais exige licença comercial de bolsa. Utilize os widgets oficiais do TradingView e os fundamentos oficiais SEC EDGAR disponíveis nesta página.");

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
        "Índices Globais (TradingView Widgets)",
        MarketCategory,
        ProviderOperationalState.LicenseRestricted,
        RequiresApiKey: false,
        AllowsPublicDisplay: false,
        AllowsRedistribution: false,
        LicenseSummary: "Feeds REST de índices (IBOV, S&P 500, Dow Jones, Nasdaq) exigem contrato comercial; exibição pública atendida pelos widgets oficiais TradingView",
        AttributionText: "Exibição pública autorizada via TradingView Widgets",
        DocumentationUrl: "https://www.tradingview.com/widget/",
        RateLimitSummary: "Widget oficial em tempo de exibição (sem persistência em banco/cache)",
        UnavailabilityReason: "Feed REST de índices exige licença comercial. Visualize IBOV, S&P 500, Nasdaq e Dow Jones nos widgets oficiais do TradingView nesta página.");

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

public sealed class ProviderGovernanceRegistry : IProviderGovernanceRegistry
{
    private readonly IReadOnlyList<ProviderGovernanceInfo> _providers;

    public ProviderGovernanceRegistry(
        IEnumerable<ICommodityProvider> commodityProviders,
        IEnumerable<IEconomicCalendarProvider> calendarProviders,
        IEnumerable<IMarketAssetProvider> marketProviders,
        BlsEconomicIndicatorProvider blsProvider,
        BeaEconomicIndicatorProvider beaProvider)
    {
        var list = new List<ProviderGovernanceInfo>
        {
            new("frankfurter-ecb", "ECB / Frankfurter v2", "fx", ProviderOperationalState.Active, false, true, true, "MIT / European Central Bank Reference Rates", "Reference rates via Frankfurter / European Central Bank", "https://frankfurter.dev/docs", "Sem chave; cache em PostgreSQL + Redis", null),
            new("bcb-ptax", "Banco Central do Brasil — PTAX", "fx", ProviderOperationalState.Active, false, true, true, "ODbL 1.0 — Dados Abertos BCB", "Fonte: Banco Central do Brasil — PTAX (Dados Abertos)", "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/documentacao", "Sem chave; cache em PostgreSQL + Redis", null),
            new("bcb-sgs", "Banco Central do Brasil — SGS", "economics", ProviderOperationalState.Active, false, true, true, "ODbL 1.0 — Dados Abertos BCB", "Fonte: Banco Central do Brasil — SGS (Dados Abertos)", "https://dadosabertos.bcb.gov.br", "Sem chave; 9 séries oficiais cacheadas em PostgreSQL + Redis", null),
            new("ecb-data", "European Central Bank (ECB Data Portal)", "economics", ProviderOperationalState.Active, false, true, true, "ECB Open Data (sem chave)", "Source: European Central Bank (ECB Data Portal)", "https://data.ecb.europa.eu/", "Sem chave; taxas básicas da Zona do Euro (MRO/DFR)", null),
            new("world-bank", "World Bank Open Data API v2", "economics", ProviderOperationalState.Active, false, true, true, "CC BY 4.0 (+ termos de resolução de disputas)", "Source: World Bank Open Data (CC BY 4.0)", "https://datahelpdesk.worldbank.org/knowledgebase/articles/889392", "Sem chave; séries macro internacionais", null),
            new("sec-edgar", "SEC EDGAR — Company Facts XBRL", "fundamentals", ProviderOperationalState.Active, false, true, true, "Domínio Público (U.S. SEC)", "Source: U.S. SEC EDGAR — Company Facts XBRL", "https://www.sec.gov/edgar/sec-api-documentation", "Sem chave; User-Agent identificado, cache de 12h", null),
            new("cvm-open-data", "CVM — Portal de Dados Abertos", "fundamentals", ProviderOperationalState.Active, false, true, true, "Dados Abertos Governo Federal (Decreto nº 8.777/2016)", "Fonte: CVM — Portal de Dados Abertos", "https://dados.cvm.gov.br/", "Sem chave; cadastro de companhias abertas cacheado 24h", null),
            blsProvider.GovernanceInfo,
            beaProvider.GovernanceInfo,
        };

        list.AddRange(commodityProviders.Select(p => p.GovernanceInfo));
        list.AddRange(calendarProviders.Select(p => p.GovernanceInfo));
        list.AddRange(marketProviders.Select(p => p.GovernanceInfo));

        _providers = list;
    }

    public IReadOnlyList<ProviderGovernanceInfo> GetAllProviders() => _providers;
}
