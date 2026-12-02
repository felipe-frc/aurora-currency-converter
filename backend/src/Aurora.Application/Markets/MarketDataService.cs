using Aurora.Application.Abstractions;
using Aurora.Domain.Common;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;

namespace Aurora.Application.Markets;

public sealed record MarketCategoryResult(
    string Category,
    bool IsAvailable,
    string? UnavailabilityReason,
    ProviderGovernanceInfo? Provider,
    IReadOnlyList<MarketAssetSnapshot> Items);

public sealed record MarketAssetDetailResult(
    string CanonicalId,
    bool IsAvailable,
    string? UnavailabilityReason,
    ProviderGovernanceInfo? Provider,
    MarketAssetSnapshot? Quote,
    IReadOnlyList<MarketOhlcBar> History);

public sealed class MarketDataService
{
    private static readonly TimeSpan QuotesCacheTtl = TimeSpan.FromMinutes(10);
    private readonly IPlatformDataStore _platformStore;
    private readonly IFinancialDataStore _financialStore;
    private readonly IFinancialCache _cache;
    private readonly IReadOnlyList<IMarketAssetProvider> _marketProviders;
    private readonly IReadOnlyList<ICommodityProvider> _commodityProviders;
    private readonly IReadOnlyList<IEconomicIndicatorProvider> _economicProviders;
    private readonly IProviderGovernanceRegistry _registry;

    public MarketDataService(
        IPlatformDataStore platformStore,
        IFinancialDataStore financialStore,
        IFinancialCache cache,
        IEnumerable<IMarketAssetProvider> marketProviders,
        IEnumerable<ICommodityProvider> commodityProviders,
        IEnumerable<IEconomicIndicatorProvider> economicProviders,
        IProviderGovernanceRegistry registry)
    {
        _platformStore = platformStore;
        _financialStore = financialStore;
        _cache = cache;
        _marketProviders = marketProviders.ToArray();
        _commodityProviders = commodityProviders.ToArray();
        _economicProviders = economicProviders.ToArray();
        _registry = registry;
    }

    public IReadOnlyList<ProviderGovernanceInfo> GetProviderGovernance() => _registry.GetAllProviders();

    public async Task<MarketCategoryResult> GetCategoryQuotesAsync(
        string category,
        CancellationToken cancellationToken)
    {
        var normalized = NormalizeCategory(category);
        var matchingProviders = _marketProviders
            .Where(p => string.Equals(p.MarketCategory, normalized, StringComparison.OrdinalIgnoreCase))
            .ToArray();

        var enabledProvider = matchingProviders.FirstOrDefault(p => p.IsEnabled);
        if (enabledProvider is null)
        {
            var representative = matchingProviders.FirstOrDefault()?.GovernanceInfo;
            var reason = representative?.UnavailabilityReason
                ?? $"No authorized market data provider is currently configured for category '{normalized}'.";
            return new MarketCategoryResult(normalized, false, reason, representative, []);
        }

        var items = await _cache.GetOrCreateAsync(
            $"markets:{normalized}:latest",
            QuotesCacheTtl,
            async ct =>
            {
                try
                {
                    var live = await enabledProvider.FetchQuotesAsync(null, ct);
                    if (live.Count > 0)
                    {
                        await _platformStore.UpsertMarketSnapshotsAsync(live, ct);
                        return live;
                    }
                }
                catch (ExternalProviderException)
                {
                    // Fallback to persisted snapshots if available
                }

                return await _platformStore.GetMarketSnapshotsAsync(normalized, ct);
            },
            cancellationToken);

        return new MarketCategoryResult(
            normalized,
            items.Count > 0,
            items.Count > 0 ? null : "Provider is enabled but returned no quotes for this window.",
            enabledProvider.GovernanceInfo,
            items);
    }

    public async Task<MarketAssetDetailResult> GetAssetDetailAsync(
        string category,
        string symbol,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(symbol) || symbol.Length > 24)
        {
            throw new DomainException("invalid_symbol", "Asset symbol must be between 1 and 24 characters.");
        }

        var normalized = NormalizeCategory(category);
        var normalizedSymbol = symbol.Trim().ToUpperInvariant();

        var matchingProviders = _marketProviders
            .Where(p => string.Equals(p.MarketCategory, normalized, StringComparison.OrdinalIgnoreCase))
            .ToArray();

        var enabledProvider = matchingProviders.FirstOrDefault(p => p.IsEnabled);
        if (enabledProvider is null)
        {
            var representative = matchingProviders.FirstOrDefault()?.GovernanceInfo;
            return new MarketAssetDetailResult(
                $"{normalized.ToUpperInvariant()}:{normalizedSymbol}",
                false,
                representative?.UnavailabilityReason ?? "Provider not configured or restricted by license terms.",
                representative,
                null,
                []);
        }

        var quotes = await enabledProvider.FetchQuotesAsync([normalizedSymbol], cancellationToken);
        var history = await enabledProvider.FetchHistoryAsync(normalizedSymbol, fromDate, toDate, cancellationToken);
        var quote = quotes.FirstOrDefault();

        return new MarketAssetDetailResult(
            quote?.AssetId.Canonical ?? $"{normalized.ToUpperInvariant()}:{normalizedSymbol}",
            quote is not null,
            quote is null ? $"Asset '{normalizedSymbol}' was not returned by {enabledProvider.GovernanceInfo.DisplayName}." : null,
            enabledProvider.GovernanceInfo,
            quote,
            history);
    }

    public async Task<IReadOnlyList<SearchableAssetItem>> SearchAssetsAsync(
        string? query,
        string? assetClass,
        int limit,
        CancellationToken cancellationToken)
    {
        var clampedLimit = Math.Clamp(limit, 1, 50);
        var q = (query ?? string.Empty).Trim();
        var classFilter = string.IsNullOrWhiteSpace(assetClass) ? null : assetClass.Trim().ToUpperInvariant();

        var results = new List<SearchableAssetItem>();

        // 1. Currencies (always active via Frankfurter/PTAX)
        if (classFilter is null or "FX" or "FIATCURRENCY")
        {
            var currencies = await _financialStore.GetActiveCurrenciesAsync(cancellationToken);
            foreach (var c in currencies)
            {
                if (Matches(q, c.Code.Value, c.NamePtBr, c.NameEnUs, $"FX:GLOBAL:{c.Code.Value}"))
                {
                    results.Add(new SearchableAssetItem(
                        $"FX:GLOBAL:{c.Code.Value}",
                        "FiatCurrency",
                        "GLOBAL",
                        c.Code.Value,
                        c.NamePtBr,
                        c.NameEnUs,
                        c.Code.Value,
                        "ECB/Frankfurter & BCB/PTAX",
                        true));
                }
            }
        }

        // 2. Economic indicators (BCB SGS + World Bank)
        if (classFilter is null or "ECON" or "ECONOMICINDICATOR")
        {
            foreach (var series in _economicProviders.SelectMany(p => p.SupportedSeries))
            {
                var canonical = $"ECON:{series.CountryCode}:{series.IndicatorCode}";
                if (Matches(q, series.IndicatorCode, series.NamePtBr, series.NameEnUs, canonical, series.CountryCode))
                {
                    results.Add(new SearchableAssetItem(
                        canonical,
                        "EconomicIndicator",
                        series.CountryCode,
                        series.IndicatorCode,
                        series.NamePtBr,
                        series.NameEnUs,
                        null,
                        series.Provider,
                        true));
                }
            }
        }

        // 3. Commodities (BCB IC-Br / EIA when enabled)
        if (classFilter is null or "CMDTY" or "COMMODITY")
        {
            foreach (var provider in _commodityProviders)
            {
                foreach (var series in provider.SupportedSeries)
                {
                    if (Matches(q, series.CommodityCode, series.NamePtBr, series.NameEnUs, series.CanonicalId, series.Category))
                    {
                        results.Add(new SearchableAssetItem(
                            series.CanonicalId,
                            "Commodity",
                            series.Category.ToUpperInvariant(),
                            series.CommodityCode,
                            series.NamePtBr,
                            series.NameEnUs,
                            series.Currency,
                            series.Provider,
                            provider.IsEnabled));
                    }
                }
            }
        }

        // 4. Persisted market snapshots (equities/indices/crypto when enabled)
        if (classFilter is null or "EQ" or "EQUITY" or "IDX" or "MARKETINDEX" or "CRYPTO" or "CRYPTOCURRENCY")
        {
            foreach (var category in new[] { "br-equities", "global-equities", "indices", "crypto" })
            {
                var snapshots = await _platformStore.GetMarketSnapshotsAsync(category, cancellationToken);
                foreach (var s in snapshots)
                {
                    if (classFilter is not null &&
                        !s.AssetId.AssetClass.ToString().Equals(classFilter, StringComparison.OrdinalIgnoreCase) &&
                        !s.AssetId.Canonical.StartsWith(classFilter + ":", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    if (Matches(q, s.AssetId.Symbol, s.Name, s.AssetId.Canonical, s.AssetId.Market))
                    {
                        results.Add(new SearchableAssetItem(
                            s.AssetId.Canonical,
                            s.AssetId.AssetClass.ToString(),
                            s.AssetId.Market,
                            s.AssetId.Symbol,
                            s.Name,
                            s.Name,
                            s.TradingCurrency,
                            s.Provider,
                            true));
                    }
                }
            }
        }

        return results
            .DistinctBy(r => r.CanonicalId, StringComparer.OrdinalIgnoreCase)
            .OrderByDescending(r => r.IsAvailable)
            .ThenBy(r => r.Symbol, StringComparer.OrdinalIgnoreCase)
            .Take(clampedLimit)
            .ToArray();
    }

    private static bool Matches(string query, params string[] fields)
    {
        if (string.IsNullOrEmpty(query))
        {
            return true;
        }

        return fields.Any(f => !string.IsNullOrEmpty(f) && f.Contains(query, StringComparison.OrdinalIgnoreCase));
    }

    private static string NormalizeCategory(string category)
    {
        var normalized = (category ?? string.Empty).Trim().ToLowerInvariant();
        return normalized switch
        {
            "br-equities" or "global-equities" or "indices" or "crypto" => normalized,
            _ => throw new DomainException("invalid_market_category", "Supported market categories are: br-equities, global-equities, indices, crypto."),
        };
    }
}
