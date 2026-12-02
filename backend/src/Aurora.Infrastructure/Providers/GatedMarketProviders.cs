using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Infrastructure.Configuration;
using Aurora.Infrastructure.Observability;
using Aurora.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Aurora.Infrastructure.Providers;

public sealed class CoinGeckoCryptoProvider : IMarketAssetProvider
{
    public const string AttributionText = "Data provided by CoinGecko (https://www.coingecko.com/en/api)";
    private static int _monthlyCallsUsed;
    private static int _budgetMonth = DateTime.UtcNow.Month;

    private static readonly IReadOnlyDictionary<string, string> SymbolToCoinId = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["BTC"] = "bitcoin",
        ["ETH"] = "ethereum",
        ["SOL"] = "solana",
        ["BNB"] = "binancecoin",
        ["XRP"] = "ripple",
        ["ADA"] = "cardano",
        ["DOGE"] = "dogecoin",
        ["TRX"] = "tron",
        ["LINK"] = "chainlink",
        ["USDC"] = "usd-coin",
        ["DOT"] = "polkadot",
        ["AVAX"] = "avalanche-2",
        ["SUI"] = "sui",
        ["LTC"] = "litecoin",
        ["UNI"] = "uniswap",
    };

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

    public static int CurrentMonthlyCallsUsed => Volatile.Read(ref _monthlyCallsUsed);

    public static void ResetMonthlyUsageForTests()
    {
        Interlocked.Exchange(ref _monthlyCallsUsed, 0);
        Interlocked.Exchange(ref _budgetMonth, DateTime.UtcNow.Month);
    }

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        "CoinGecko Demo API",
        MarketCategory,
        IsEnabled ? ProviderOperationalState.Active : ProviderOperationalState.CredentialRequired,
        RequiresApiKey: true,
        AllowsPublicDisplay: true,
        AllowsRedistribution: false,
        LicenseSummary: "CoinGecko Demo Plan (gratuito com atribuição obrigatória e link; exibição pública permitida; cache efêmero <=24h em Redis sem persistência permanente em PostgreSQL; redistribuição/exportação CSV bloqueadas)",
        AttributionText: AttributionText,
        DocumentationUrl: "https://docs.coingecko.com/reference/introduction",
        RateLimitSummary: $"Demo: até 100 req/min e orçamento controlado de {_options.CoinGeckoMonthlyCreditBudget:N0}/10.000 créditos/mês (TTL Redis 10 min)",
        UnavailabilityReason: IsEnabled
            ? null
            : "Chave CoinGecko Demo ausente ou inválida (Providers:CoinGecko:ApiKey). Regrave com scripts/Save-AuroraSecret.ps1 -Provider CoinGecko.",
        KnownLimitation: "Sem persistência permanente em PostgreSQL e sem exportação CSV por conformidade aos Termos de Serviço CoinGecko Demo.");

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
            _telemetry.RecordProviderCall(ProviderSlug, "rate_limited", 0);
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
            ? string.Join(',', symbols.Select(ResolveCoinId).Select(Uri.EscapeDataString))
            : string.Join(',', SymbolToCoinId.Values);

        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            $"coins/markets?vs_currency=usd&ids={ids}&order=market_cap_desc&per_page=25&page=1&sparkline=false&price_change_percentage=24h");
        request.Headers.Add("x-cg-demo-api-key", _options.CoinGecko.ApiKey!.Trim());

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                var code = response.StatusCode == HttpStatusCode.TooManyRequests
                    ? ExternalProviderErrorCode.RateLimited
                    : ExternalProviderErrorCode.UpstreamUnavailable;
                throw new ExternalProviderException("CoinGecko", code, $"CoinGecko returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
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
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not ExternalProviderException && !cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException("CoinGecko", ExternalProviderErrorCode.UpstreamUnavailable, "CoinGecko request failed.", null, ex);
        }
    }

    public async Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        if (!IsEnabled)
        {
            return [];
        }

        ReserveMonthlyCredit();

        var coinId = ResolveCoinId(symbol);
        var days = Math.Clamp(toDate.DayNumber - fromDate.DayNumber, 7, 365);

        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            $"coins/{Uri.EscapeDataString(coinId)}/market_chart?vs_currency=usd&days={days}&interval=daily");
        request.Headers.Add("x-cg-demo-api-key", _options.CoinGecko.ApiKey!.Trim());

        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!doc.RootElement.TryGetProperty("prices", out var pricesEl) || pricesEl.ValueKind != JsonValueKind.Array)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, "empty", sw.Elapsed.TotalMilliseconds);
                return [];
            }

            var bars = new List<MarketOhlcBar>();
            foreach (var point in pricesEl.EnumerateArray())
            {
                if (point.ValueKind != JsonValueKind.Array || point.GetArrayLength() < 2)
                {
                    continue;
                }

                if (!point[0].TryGetInt64(out var unixMs) || !point[1].TryGetDecimal(out var price) || price <= 0m)
                {
                    continue;
                }

                var ts = DateTimeOffset.FromUnixTimeMilliseconds(unixMs);
                bars.Add(new MarketOhlcBar(ts, price, price, price, price, null, "CoinGecko"));
            }

            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
            return bars
                .GroupBy(b => DateOnly.FromDateTime(b.Timestamp.UtcDateTime))
                .Select(g => g.OrderByDescending(x => x.Timestamp).First())
                .OrderBy(b => b.Timestamp)
                .ToArray();
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "error", sw.Elapsed.TotalMilliseconds);
            return [];
        }
    }

    private static string ResolveCoinId(string symbolOrId)
    {
        var trimmed = symbolOrId.Trim();
        return SymbolToCoinId.TryGetValue(trimmed, out var id)
            ? id
            : trimmed.ToLowerInvariant();
    }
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
        LicenseSummary: "Plano gratuito restrito a testes/MVP; visualização pública de ações B3 atendida por TradingView Widgets + CVM Dados Abertos (Cadastro, DFP e ITR)",
        AttributionText: "Visualização pública via TradingView Widgets; cadastro e demonstrações contábeis via CVM Dados Abertos",
        DocumentationUrl: "https://brapi.dev/docs",
        RateLimitSummary: "Gratuito: 1 requisição simultânea, 1 ativo/chamada",
        UnavailabilityReason: IsEnabled
            ? null
            : "Feed REST programático de cotações B3 exige licença comercial. A visualização de mercado é atendida pelos widgets oficiais do TradingView e os fundamentos contábeis pelos arquivos DFP/ITR oficiais da CVM.",
        ConfigurationState: IsEnabled ? ProviderConfigurationState.Enabled : ProviderConfigurationState.LicenseRestricted,
        HealthStatus: ProviderHealthStatus.NotYetValidated,
        KnownLimitation: "Feed REST programático desabilitado por licenciamento; visualização pública e fundamentos contábeis operacionais via TradingView + CVM.");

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
            : "Feed REST programático de ações globais exige licença comercial de bolsa. A visualização pública é atendida pelos widgets oficiais do TradingView e os fundamentos contábeis via SEC EDGAR.",
        ConfigurationState: IsEnabled ? ProviderConfigurationState.Enabled : ProviderConfigurationState.LicenseRestricted,
        HealthStatus: ProviderHealthStatus.NotYetValidated,
        KnownLimitation: "Feed REST programático desabilitado por licenciamento; visualização pública e fundamentos XBRL operacionais via TradingView + SEC EDGAR.");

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
        UnavailabilityReason: "Feed REST programático de índices exige licença comercial. A visualização pública está ativa nos widgets oficiais do TradingView (alguns índices EUA exibidos via referências indicativas FOREXCOM/CFD, identificadas no painel).",
        ConfigurationState: ProviderConfigurationState.LicenseRestricted,
        HealthStatus: ProviderHealthStatus.NotYetValidated,
        KnownLimitation: "Somente visualização via widgets oficiais TradingView (sem armazenamento em banco/cache e sem exportação CSV).");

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
    private readonly IReadOnlyList<ProviderGovernanceInfo> _baselines;
    private readonly ProviderHealthTracker _healthTracker;
    private readonly AuroraDbContext _db;

    public ProviderGovernanceRegistry(
        IEnumerable<ICommodityProvider> commodityProviders,
        IEnumerable<IEconomicCalendarProvider> calendarProviders,
        IEnumerable<IMarketAssetProvider> marketProviders,
        BlsEconomicIndicatorProvider blsProvider,
        BeaEconomicIndicatorProvider beaProvider,
        ProviderHealthTracker healthTracker,
        AuroraDbContext db)
    {
        _healthTracker = healthTracker;
        _db = db;

        var list = new List<ProviderGovernanceInfo>
        {
            new("frankfurter-ecb", "ECB / Frankfurter v2", "fx", ProviderOperationalState.Active, false, true, true, "MIT / European Central Bank Reference Rates", "Reference rates via Frankfurter / European Central Bank", "https://frankfurter.dev/docs", "Sem chave; cache em PostgreSQL + Redis", null, KnownLimitation: "Taxas de referência diárias BCE (dias úteis europeus; sem publicação em feriados TARGET)."),
            new("bcb-ptax", "Banco Central do Brasil — PTAX", "fx", ProviderOperationalState.Active, false, true, true, "ODbL 1.0 — Dados Abertos BCB", "Fonte: Banco Central do Brasil — PTAX (Dados Abertos)", "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/documentacao", "Sem chave; cache em PostgreSQL + Redis", null, KnownLimitation: "Taxa oficial de referência PTAX em dias úteis bancários no Brasil."),
            new("bcb-sgs", "Banco Central do Brasil — SGS", "economics", ProviderOperationalState.Active, false, true, true, "ODbL 1.0 — Dados Abertos BCB", "Fonte: Banco Central do Brasil — SGS (Dados Abertos)", "https://dadosabertos.bcb.gov.br", "Sem chave; 9 séries oficiais cacheadas em PostgreSQL + Redis", null),
            new("ecb-data", "European Central Bank (ECB Data Portal)", "economics", ProviderOperationalState.Active, false, true, true, "ECB Open Data (sem chave)", "Source: European Central Bank (ECB Data Portal)", "https://data.ecb.europa.eu/", "Sem chave; taxas básicas da Zona do Euro (MRO/DFR)", null),
            new("eurostat", "Eurostat (Comissão Europeia)", "economics", ProviderOperationalState.Active, false, true, true, "Eurostat Open Data (reutilização comercial e não comercial autorizada com atribuição)", "Source: Eurostat — European Commission Statistical Office", "https://ec.europa.eu/eurostat/web/main/data/database", "Sem chave; HICP (COICOP 2018), Desemprego e PIB trimestral EA21", null),
            new("ibge-sidra", "IBGE — SIDRA (Contas Nacionais)", "economics", ProviderOperationalState.Active, false, true, true, "Dados Abertos do Governo Federal (Decreto nº 8.777/2016)", "Fonte: IBGE — SIDRA / Contas Nacionais Trimestrais", "https://apisidra.ibge.gov.br/", "Sem chave; PIB trimestral Brasil (Tabela 5932)", null),
            new("bis-data", "BIS Data Portal (Policy Rates)", "economics", ProviderOperationalState.Active, false, true, true, "BIS Open Data (uso público com atribuição obrigatória)", "Source: Bank for International Settlements (WS_CBPOL)", "https://data.bis.org/", "Sem chave; taxa básica de política monetária dos EUA (Fed)", null),
            new("world-bank", "World Bank Open Data API v2", "economics", ProviderOperationalState.Active, false, true, true, "CC BY 4.0 (+ termos de resolução de disputas)", "Source: World Bank Open Data (CC BY 4.0)", "https://datahelpdesk.worldbank.org/knowledgebase/articles/889392", "Sem chave; séries macro anuais internacionais", null),
            new("sec-edgar", "SEC EDGAR — Company Facts XBRL", "fundamentals", ProviderOperationalState.Active, false, true, true, "Domínio Público (U.S. SEC)", "Source: U.S. SEC EDGAR — Company Facts XBRL", "https://www.sec.gov/edgar/sec-api-documentation", "Sem chave; User-Agent identificado (<=10 req/s), cache 12h", null),
            new("cvm-open-data", "CVM — Portal de Dados Abertos (Cadastro, DFP & ITR)", "fundamentals", ProviderOperationalState.Active, false, true, true, "Dados Abertos Governo Federal (Decreto nº 8.777/2016)", "Fonte: CVM — Portal de Dados Abertos", "https://dados.cvm.gov.br/", "Sem chave; cadastro deduplicado e arquivos DFP/ITR cacheados 24h", null),
            blsProvider.GovernanceInfo,
            beaProvider.GovernanceInfo,
        };

        list.AddRange(commodityProviders.Select(p => p.GovernanceInfo));
        list.AddRange(calendarProviders.Select(p => p.GovernanceInfo));
        list.AddRange(marketProviders.Select(p => p.GovernanceInfo));

        _baselines = list;
    }

    public IReadOnlyList<ProviderGovernanceInfo> GetAllProviders()
    {
        // Query real persisted ingestion evidence from PostgreSQL to ground operational status
        Dictionary<string, (DateTimeOffset Ingested, string MaxRef)> persistedEvidence = new(StringComparer.OrdinalIgnoreCase);
        try
        {
            var econRows = _db.EconomicIndicators
                .AsNoTracking()
                .GroupBy(e => e.Provider)
                .Select(g => new { Provider = g.Key, MaxIngested = g.Max(x => x.IngestedAtUtc), MaxRef = g.Max(x => x.ReferenceDate) })
                .ToList();
            foreach (var r in econRows)
            {
                persistedEvidence[MapProviderNameToSlug(r.Provider)] = (r.MaxIngested, r.MaxRef.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
            }

            var cmdtyRows = _db.CommodityObservations
                .AsNoTracking()
                .GroupBy(c => c.Provider)
                .Select(g => new { Provider = g.Key, MaxIngested = g.Max(x => x.IngestedAtUtc), MaxRef = g.Max(x => x.ReferenceDate) })
                .ToList();
            foreach (var r in cmdtyRows)
            {
                persistedEvidence[MapProviderNameToSlug(r.Provider)] = (r.MaxIngested, r.MaxRef.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
            }

            var fxRows = _db.ExchangeRates
                .AsNoTracking()
                .GroupBy(f => f.Provider)
                .Select(g => new { Provider = g.Key, MaxIngested = g.Max(x => x.IngestedAtUtc), MaxRef = g.Max(x => x.ReferenceTimestamp) })
                .ToList();
            foreach (var r in fxRows)
            {
                persistedEvidence[MapProviderNameToSlug(r.Provider)] = (r.MaxIngested, r.MaxRef.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
            }

            var calRows = _db.EconomicCalendarEvents
                .AsNoTracking()
                .GroupBy(c => c.SourceName)
                .Select(g => new { Provider = g.Key, MaxIngested = g.Max(x => x.IngestedAtUtc), MaxRef = g.Max(x => x.ScheduledAtUtc) })
                .ToList();
            foreach (var r in calRows)
            {
                var slug = r.Provider.Contains("IBGE", StringComparison.OrdinalIgnoreCase) ? "ibge-calendar" : "international-calendar";
                if (!persistedEvidence.TryGetValue(slug, out var cur) || r.MaxIngested > cur.Ingested)
                {
                    persistedEvidence[slug] = (r.MaxIngested, r.MaxRef.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
                }
            }
        }
        catch
        {
            // Non-fatal: fall back cleanly to runtime tracker evidence
        }

        return _baselines.Select(b =>
        {
            persistedEvidence.TryGetValue(b.Slug, out var ev);
            return _healthTracker.Enrich(
                b,
                lastPersistedIngestedUtc: ev.Ingested == default ? null : ev.Ingested,
                lastValidObservationDate: ev.MaxRef);
        }).ToArray();
    }

    private static string MapProviderNameToSlug(string providerName)
    {
        if (providerName.Contains("Frankfurter", StringComparison.OrdinalIgnoreCase) || providerName.Contains("ECB/Frankfurter", StringComparison.OrdinalIgnoreCase))
        {
            return "frankfurter-ecb";
        }

        if (providerName.Contains("PTAX", StringComparison.OrdinalIgnoreCase))
        {
            return "bcb-ptax";
        }

        if (providerName.Contains("IC-Br", StringComparison.OrdinalIgnoreCase))
        {
            return "bcb-icbr";
        }

        if (providerName.Contains("BCB/SGS", StringComparison.OrdinalIgnoreCase))
        {
            return "bcb-sgs";
        }

        if (providerName.Contains("ECB Data", StringComparison.OrdinalIgnoreCase))
        {
            return "ecb-data";
        }

        if (providerName.Contains("Eurostat", StringComparison.OrdinalIgnoreCase))
        {
            return "eurostat";
        }

        if (providerName.Contains("SIDRA", StringComparison.OrdinalIgnoreCase))
        {
            return "ibge-sidra";
        }

        if (providerName.Contains("BIS", StringComparison.OrdinalIgnoreCase))
        {
            return "bis-data";
        }

        if (providerName.Contains("Pink Sheet", StringComparison.OrdinalIgnoreCase))
        {
            return "world-bank-pink-sheet";
        }

        if (providerName.Contains("WorldBank", StringComparison.OrdinalIgnoreCase))
        {
            return "world-bank";
        }

        if (providerName.Contains("BLS", StringComparison.OrdinalIgnoreCase))
        {
            return "bls-v2";
        }

        if (providerName.Contains("BEA", StringComparison.OrdinalIgnoreCase))
        {
            return "bea";
        }

        if (providerName.Contains("EIA", StringComparison.OrdinalIgnoreCase))
        {
            return "eia";
        }

        return providerName.ToLowerInvariant();
    }
}
