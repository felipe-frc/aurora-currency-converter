using System.Globalization;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Infrastructure.Configuration;
using Aurora.Infrastructure.Observability;
using Aurora.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Aurora.Infrastructure.Providers;

/// <summary>Demo credentials do not establish rights to redistribute reusable data from a public API.
/// Public crypto display uses official TradingView embeds; no CoinGecko requests/cache/storage.</summary>
public sealed class CoinGeckoCryptoProvider : IMarketAssetProvider
{
    public const string AttributionText = "Powered by CoinGecko (https://www.coingecko.com/en/api)";
    private readonly ProviderOptions _options;
    public CoinGeckoCryptoProvider(IOptions<ProviderOptions> options) => _options = options.Value;
    public string ProviderSlug => "coingecko";
    public string MarketCategory => "crypto";
    public bool IsEnabled => false;
    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug, "CoinGecko Demo API", MarketCategory, ProviderOperationalState.LicenseRestricted,
        RequiresApiKey: true, AllowsPublicDisplay: false, AllowsRedistribution: false,
        LicenseSummary: "Demo: testing/exploration. Public reusable JSON redistribution rights have not been established; REST quotes/history/export disabled. Official TradingView display remains available.",
        AttributionText: AttributionText,
        DocumentationUrl: "https://support.coingecko.com/articles/1043089972-what-are-the-differences-between-commercial-and-custom-licenses",
        RateLimitSummary: "Published Demo quota: 10,000 credits/month, 100 requests/min (2026-12-03). Aurora makes zero calls; account-specific consumption has not been independently confirmed.",
        UnavailabilityReason: "CoinGecko Demo programmatic quotes/history remain disabled pending explicit redistribution permission. Programmatic daily crypto data is served by Coin Metrics Community API (CC BY-NC 4.0) alongside official TradingView widgets.",
        ConfigurationState: ProviderConfigurationState.LicenseRestricted,
        HealthStatus: ProviderHealthStatus.NotYetValidated,
        KnownLimitation: _options.CoinGecko.IsOperational
            ? "Credential configured; authentication is not re-tested because public data operations are license-restricted. No cache or durable storage is used."
            : "Public data operations are license-restricted independently of credential configuration.");
    public Task<IReadOnlyList<MarketAssetSnapshot>> FetchQuotesAsync(
        IReadOnlyCollection<string>? symbols, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MarketAssetSnapshot>>([]);
    public Task<IReadOnlyList<MarketOhlcBar>> FetchHistoryAsync(
        string symbol, DateOnly fromDate, DateOnly toDate, CancellationToken cancellationToken) =>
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

    private static readonly TimeSpan PersistedEvidenceTtl = TimeSpan.FromSeconds(30);
    private static readonly object EvidenceCacheLock = new();
    private static DateTimeOffset _evidenceCachedAtUtc = DateTimeOffset.MinValue;
    private static Dictionary<string, (DateTimeOffset Ingested, string MaxRef)>? _cachedPersistedEvidence;

    public IReadOnlyList<ProviderGovernanceInfo> GetAllProviders()
    {
        var persistedEvidence = GetOrRefreshPersistedEvidence();

        return _baselines.Select(b =>
        {
            persistedEvidence.TryGetValue(b.Slug, out var ev);
            return _healthTracker.Enrich(
                b,
                lastPersistedIngestedUtc: ev.Ingested == default ? null : ev.Ingested,
                lastValidObservationDate: ev.MaxRef);
        }).ToArray();
    }

    private Dictionary<string, (DateTimeOffset Ingested, string MaxRef)> GetOrRefreshPersistedEvidence()
    {
        var now = DateTimeOffset.UtcNow;
        var cached = _cachedPersistedEvidence;
        if (cached is not null && (now - _evidenceCachedAtUtc) < PersistedEvidenceTtl)
        {
            return cached;
        }

        lock (EvidenceCacheLock)
        {
            if (_cachedPersistedEvidence is not null && (DateTimeOffset.UtcNow - _evidenceCachedAtUtc) < PersistedEvidenceTtl)
            {
                return _cachedPersistedEvidence;
            }

            // Query real persisted ingestion evidence from PostgreSQL at most once per 30s TTL
            // instead of running 5 full-table GROUP BY scans on every /api/v1/providers request.
            var persistedEvidence = new Dictionary<string, (DateTimeOffset Ingested, string MaxRef)>(StringComparer.OrdinalIgnoreCase);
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

                var marketRows = _db.MarketAssetSnapshots
                    .AsNoTracking()
                    .GroupBy(m => m.Provider)
                    .Select(g => new { Provider = g.Key, MaxIngested = g.Max(x => x.IngestedAtUtc), MaxRef = g.Max(x => x.QuoteTimestamp) })
                    .ToList();
                foreach (var r in marketRows)
                {
                    persistedEvidence[MapProviderNameToSlug(r.Provider)] = (r.MaxIngested, r.MaxRef.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
                }

                _cachedPersistedEvidence = persistedEvidence;
                _evidenceCachedAtUtc = DateTimeOffset.UtcNow;
            }
            catch
            {
                // Non-fatal: fall back cleanly to last cached evidence or runtime tracker evidence
                return _cachedPersistedEvidence ?? persistedEvidence;
            }

            return persistedEvidence;
        }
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

        if (providerName.Contains("Coin Metrics", StringComparison.OrdinalIgnoreCase) ||
            providerName.Contains("coinmetrics", StringComparison.OrdinalIgnoreCase))
        {
            return "coinmetrics";
        }

        return providerName.ToLowerInvariant();
    }
}
