using Aurora.Domain.Assets;
using Aurora.Domain.Common;
using Aurora.Domain.ValueObjects;

namespace Aurora.Domain.MarketData;

public sealed record ExchangeRate
{
    public const decimal MaxExchangeRate = 1_000_000_000m; // 10^9
    public const int RateScale = 10;

    public CurrencyPair Pair { get; }
    public decimal Rate { get; }
    public DateTimeOffset ReferenceTimestamp { get; }
    public DateTimeOffset IngestedAtUtc { get; }
    public string Provider { get; }
    public DataGranularity Granularity { get; }
    public ValidityState Validity { get; }
    public bool IsStale => Validity == ValidityState.Stale;

    public ExchangeRate(
        CurrencyPair pair,
        decimal rate,
        DateTimeOffset referenceTimestamp,
        DateTimeOffset ingestedAtUtc,
        string provider,
        DataGranularity granularity = DataGranularity.Daily,
        ValidityState validity = ValidityState.Valid)
    {
        if (rate <= 0m || rate > MaxExchangeRate)
        {
            throw new DomainException(
                "invalid_exchange_rate",
                $"Exchange rate for {pair} must be strictly positive and not exceed {MaxExchangeRate}.");
        }

        if (referenceTimestamp == default)
        {
            throw new DomainException("invalid_timestamp", "Official quote reference timestamp is required.");
        }

        if (ingestedAtUtc == default)
        {
            throw new DomainException("invalid_timestamp", "Ingestion UTC timestamp is required.");
        }

        if (string.IsNullOrWhiteSpace(provider))
        {
            throw new DomainException("invalid_provider", "Quote provenance provider is required.");
        }

        Pair = pair;
        Rate = decimal.Round(rate, RateScale, MidpointRounding.ToEven);
        ReferenceTimestamp = referenceTimestamp.ToUniversalTime();
        IngestedAtUtc = ingestedAtUtc.ToUniversalTime();
        Provider = provider.Trim();
        Granularity = granularity;
        Validity = validity;
    }

    public ExchangeRate Invert()
    {
        if (Pair.IsIdentity)
        {
            return this;
        }

        var invertedRate = decimal.Round(1m / Rate, RateScale, MidpointRounding.ToEven);
        if (invertedRate <= 0m || invertedRate > MaxExchangeRate)
        {
            throw new DomainException("invalid_exchange_rate", $"Inverted rate for {Pair} is out of bounds.");
        }

        return new ExchangeRate(
            Pair.Inverse(),
            invertedRate,
            ReferenceTimestamp,
            IngestedAtUtc,
            Provider,
            Granularity,
            Validity);
    }

    public ExchangeRate WithValidity(ValidityState validity) =>
        new(Pair, Rate, ReferenceTimestamp, IngestedAtUtc, Provider, Granularity, validity);
}

public sealed record MarketQuote
{
    public AssetIdentifier Asset { get; }
    public CurrencyCode? TradingCurrency { get; }
    public decimal Value { get; }
    public DateTimeOffset ReferenceTimestamp { get; }
    public DateTimeOffset IngestedAtUtc { get; }
    public string Provider { get; }
    public DataGranularity Granularity { get; }
    public ValidityState Validity { get; }
    public bool IsStale => Validity == ValidityState.Stale;

    public MarketQuote(
        AssetIdentifier asset,
        CurrencyCode? tradingCurrency,
        decimal value,
        DateTimeOffset referenceTimestamp,
        DateTimeOffset ingestedAtUtc,
        string provider,
        DataGranularity granularity,
        ValidityState validity)
    {
        if (string.IsNullOrEmpty(asset.Canonical))
        {
            throw new DomainException("invalid_asset_identifier", "Asset identifier is required.");
        }

        if (asset.AssetClass != AssetClass.EconomicIndicator && asset.AssetClass != AssetClass.MarketIndex && value <= 0m)
        {
            throw new DomainException("invalid_quote_value", "Tradable asset quote value must be positive.");
        }

        if (referenceTimestamp == default || ingestedAtUtc == default)
        {
            throw new DomainException("invalid_timestamp", "Reference and ingestion timestamps are required.");
        }

        if (string.IsNullOrWhiteSpace(provider))
        {
            throw new DomainException("invalid_provider", "Provider provenance is required.");
        }

        Asset = asset;
        TradingCurrency = tradingCurrency;
        Value = value;
        ReferenceTimestamp = referenceTimestamp.ToUniversalTime();
        IngestedAtUtc = ingestedAtUtc.ToUniversalTime();
        Provider = provider.Trim();
        Granularity = granularity;
        Validity = validity;
    }

    public bool TryCalculatePercentageChange(MarketQuote baseline, out decimal percentageChange)
    {
        percentageChange = 0m;

        if (Asset != baseline.Asset ||
            TradingCurrency != baseline.TradingCurrency ||
            Granularity != baseline.Granularity ||
            !string.Equals(Provider, baseline.Provider, StringComparison.OrdinalIgnoreCase) ||
            baseline.Value == 0m ||
            ReferenceTimestamp <= baseline.ReferenceTimestamp)
        {
            return false;
        }

        percentageChange = decimal.Round(((Value - baseline.Value) / Math.Abs(baseline.Value)) * 100m, 6, MidpointRounding.ToEven);
        return true;
    }
}

public sealed record EconomicIndicatorObservation(
    string IndicatorCode,
    string SourceSeriesCode,
    string CountryCode,
    string NamePtBr,
    string NameEnUs,
    string Unit,
    DataGranularity Frequency,
    string TimeZoneId,
    decimal Value,
    DateOnly ReferenceDate,
    DateTimeOffset IngestedAtUtc,
    string Provider,
    string Attribution)
{
    public string? ObservationStatus { get; init; }
}
