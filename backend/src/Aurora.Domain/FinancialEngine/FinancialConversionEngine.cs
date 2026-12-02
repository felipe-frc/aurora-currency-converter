using Aurora.Domain.Assets;
using Aurora.Domain.Common;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;

namespace Aurora.Domain.FinancialEngine;

public sealed record ConversionComputation(
    Money Source,
    Money Target,
    decimal EffectiveRate,
    int MinorUnits,
    MidpointRounding RoundingPolicy,
    DateTimeOffset QuoteTimestamp,
    string Provider,
    bool IsStale,
    string ResolutionMode);

public static class FinancialConversionEngine
{
    public const int MaxBatchSize = 25;
    private static readonly TimeSpan MaxTriangulationTimestampSkew = TimeSpan.FromHours(48);

    public static ConversionComputation ConvertIdentity(
        Money source,
        DateTimeOffset referenceTimestamp,
        string provider = "Identity/ISO4217",
        MidpointRounding roundingPolicy = MidpointRounding.ToEven)
    {
        var validated = Money.ForConversionInput(source.Amount, source.Currency);
        var rounded = validated.RoundToCurrency(roundingPolicy);
        var minorUnits = Iso4217Catalog.GetMinorUnits(source.Currency);

        return new ConversionComputation(
            validated,
            rounded,
            1m,
            minorUnits,
            roundingPolicy,
            referenceTimestamp.ToUniversalTime(),
            provider,
            false,
            "Identity");
    }

    public static ConversionComputation ConvertDirect(
        Money source,
        ExchangeRate quote,
        MidpointRounding roundingPolicy = MidpointRounding.ToEven)
    {
        var validated = Money.ForConversionInput(source.Amount, source.Currency);

        if (quote.Pair.Base != validated.Currency)
        {
            throw new DomainException(
                "currency_mismatch",
                $"Source currency {validated.Currency} does not match rate base currency {quote.Pair.Base}.");
        }

        decimal rawConverted;
        try
        {
            rawConverted = checked(validated.Amount * quote.Rate);
        }
        catch (OverflowException)
        {
            throw new DomainException("amount_overflow", "Converted monetary amount caused decimal overflow.");
        }

        if (rawConverted > Money.MaxMonetaryAmount)
        {
            throw new DomainException("amount_overflow", $"Converted monetary amount exceeds maximum limit ({Money.MaxMonetaryAmount}).");
        }

        var targetMoney = new Money(rawConverted, quote.Pair.Quote).RoundToCurrency(roundingPolicy);
        var minorUnits = Iso4217Catalog.GetMinorUnits(quote.Pair.Quote);

        return new ConversionComputation(
            validated,
            targetMoney,
            quote.Rate,
            minorUnits,
            roundingPolicy,
            quote.ReferenceTimestamp,
            quote.Provider,
            quote.IsStale,
            quote.Pair.IsIdentity ? "Identity" : "Direct");
    }

    public static ConversionComputation ConvertInverse(
        Money source,
        ExchangeRate inverseQuote,
        MidpointRounding roundingPolicy = MidpointRounding.ToEven)
    {
        var validated = Money.ForConversionInput(source.Amount, source.Currency);

        if (inverseQuote.Pair.Quote != validated.Currency)
        {
            throw new DomainException(
                "currency_mismatch",
                $"Source currency {validated.Currency} does not match inverse rate quote currency {inverseQuote.Pair.Quote}.");
        }

        // Preserve full 28-digit decimal precision during division before final monetary rounding.
        decimal rawConverted;
        decimal effectiveRate;
        try
        {
            effectiveRate = decimal.Round(1m / inverseQuote.Rate, ExchangeRate.RateScale, MidpointRounding.ToEven);
            rawConverted = checked(validated.Amount / inverseQuote.Rate);
        }
        catch (OverflowException)
        {
            throw new DomainException("amount_overflow", "Inverse monetary conversion caused decimal overflow.");
        }

        if (rawConverted > Money.MaxMonetaryAmount)
        {
            throw new DomainException("amount_overflow", $"Converted monetary amount exceeds maximum limit ({Money.MaxMonetaryAmount}).");
        }

        var targetCurrency = inverseQuote.Pair.Base;
        var targetMoney = new Money(rawConverted, targetCurrency).RoundToCurrency(roundingPolicy);
        var minorUnits = Iso4217Catalog.GetMinorUnits(targetCurrency);

        return new ConversionComputation(
            validated,
            targetMoney,
            effectiveRate,
            minorUnits,
            roundingPolicy,
            inverseQuote.ReferenceTimestamp,
            inverseQuote.Provider,
            inverseQuote.IsStale,
            "Inverse");
    }

    /// <summary>
    /// Converts from source currency A to target currency B using pivot currency P
    /// given rates P->A and P->B from the same provider methodology without premature intermediate rounding.
    /// </summary>
    public static ConversionComputation ConvertCrossViaPivot(
        Money source,
        ExchangeRate pivotToSource,
        ExchangeRate pivotToTarget,
        MidpointRounding roundingPolicy = MidpointRounding.ToEven)
    {
        var validated = Money.ForConversionInput(source.Amount, source.Currency);

        if (pivotToSource.Pair.Base != pivotToTarget.Pair.Base)
        {
            throw new DomainException("currency_mismatch", "Cross-rate triangulation requires a shared pivot base currency.");
        }

        if (pivotToSource.Pair.Quote != validated.Currency)
        {
            throw new DomainException("currency_mismatch", "First leg quote currency must match source currency.");
        }

        if (!string.Equals(pivotToSource.Provider, pivotToTarget.Provider, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainException(
                "incompatible_methodology",
                "Cross-rate triangulation cannot silently combine rates from different providers.");
        }

        var skew = (pivotToSource.ReferenceTimestamp - pivotToTarget.ReferenceTimestamp).Duration();
        if (skew > MaxTriangulationTimestampSkew)
        {
            throw new DomainException(
                "incompatible_timestamps",
                "Cross-rate legs exceed the maximum permitted reference timestamp skew.");
        }

        decimal rawConverted;
        decimal crossRate;
        try
        {
            // A -> B via P: (amount / rate(P->A)) * rate(P->B) without intermediate rounding
            crossRate = decimal.Round(pivotToTarget.Rate / pivotToSource.Rate, ExchangeRate.RateScale, MidpointRounding.ToEven);
            rawConverted = checked((validated.Amount * pivotToTarget.Rate) / pivotToSource.Rate);
        }
        catch (OverflowException)
        {
            throw new DomainException("amount_overflow", "Cross-rate conversion caused decimal overflow.");
        }

        if (crossRate <= 0m || crossRate > ExchangeRate.MaxExchangeRate)
        {
            throw new DomainException("invalid_exchange_rate", "Computed cross-rate is outside permitted bounds.");
        }

        if (rawConverted > Money.MaxMonetaryAmount)
        {
            throw new DomainException("amount_overflow", $"Converted monetary amount exceeds maximum limit ({Money.MaxMonetaryAmount}).");
        }

        var targetCurrency = pivotToTarget.Pair.Quote;
        var targetMoney = new Money(rawConverted, targetCurrency).RoundToCurrency(roundingPolicy);
        var minorUnits = Iso4217Catalog.GetMinorUnits(targetCurrency);
        var effectiveTimestamp = pivotToSource.ReferenceTimestamp <= pivotToTarget.ReferenceTimestamp
            ? pivotToSource.ReferenceTimestamp
            : pivotToTarget.ReferenceTimestamp;
        var isStale = pivotToSource.IsStale || pivotToTarget.IsStale;

        return new ConversionComputation(
            validated,
            targetMoney,
            crossRate,
            minorUnits,
            roundingPolicy,
            effectiveTimestamp,
            pivotToSource.Provider,
            isStale,
            $"CrossVia{pivotToSource.Pair.Base}");
    }

    public static IReadOnlyList<ConversionComputation> ConvertBatch(
        IReadOnlyList<(Money Source, CurrencyCode Target)> requests,
        Func<CurrencyPair, ConversionComputation> pairConverter)
    {
        if (requests is null || requests.Count == 0)
        {
            throw new DomainException("empty_batch", "Batch conversion requires at least one item.");
        }

        if (requests.Count > MaxBatchSize)
        {
            throw new DomainException("batch_limit_exceeded", $"Batch conversion cannot exceed {MaxBatchSize} items.");
        }

        var results = new List<ConversionComputation>(requests.Count);
        foreach (var (source, target) in requests)
        {
            Money.ForConversionInput(source.Amount, source.Currency);
            Iso4217Catalog.GetRequired(target);
            results.Add(pairConverter(new CurrencyPair(source.Currency, target)));
        }

        return results;
    }
}
