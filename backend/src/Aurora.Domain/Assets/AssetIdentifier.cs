using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Aurora.Domain.Common;

namespace Aurora.Domain.Assets;

public enum AssetClass
{
    FiatCurrency,
    Equity,
    MarketIndex,
    Cryptocurrency,
    Commodity,
    EconomicIndicator,
}

public enum DataGranularity
{
    RealTime,
    Intraday,
    Daily,
    Weekly,
    Monthly,
    Quarterly,
    Historical,
    Annual,
}

public enum ValidityState
{
    Valid,
    Delayed,
    Stale,
}

public readonly record struct AssetIdentifier
{
    private static readonly Regex SegmentRegex = new("^[A-Z0-9._-]{1,24}$", RegexOptions.Compiled);

    public AssetClass AssetClass { get; }
    public string Market { get; }
    public string Symbol { get; }
    public string Canonical { get; }

    [JsonConstructor]
    public AssetIdentifier(AssetClass assetClass, string market, string symbol)
    {
        if (string.IsNullOrWhiteSpace(market) || string.IsNullOrWhiteSpace(symbol))
        {
            throw new DomainException("invalid_asset_identifier", "Asset market and symbol are required.");
        }

        var normalizedMarket = market.Trim().ToUpperInvariant();
        var normalizedSymbol = symbol.Trim().ToUpperInvariant();

        if (!SegmentRegex.IsMatch(normalizedMarket) || !SegmentRegex.IsMatch(normalizedSymbol))
        {
            throw new DomainException("invalid_asset_identifier", "Asset market or symbol contains invalid characters.");
        }

        AssetClass = assetClass;
        Market = normalizedMarket;
        Symbol = normalizedSymbol;
        Canonical = $"{GetPrefix(assetClass)}:{normalizedMarket}:{normalizedSymbol}";
    }

    private static string GetPrefix(AssetClass assetClass) =>
        assetClass switch
        {
            AssetClass.FiatCurrency => "FX",
            AssetClass.Equity => "EQ",
            AssetClass.MarketIndex => "IDX",
            AssetClass.Cryptocurrency => "CRYPTO",
            AssetClass.Commodity => "CMDTY",
            AssetClass.EconomicIndicator => "ECON",
            _ => throw new DomainException("invalid_asset_identifier", "Unsupported asset class."),
        };

    public override string ToString() => Canonical ?? string.Empty;
}
