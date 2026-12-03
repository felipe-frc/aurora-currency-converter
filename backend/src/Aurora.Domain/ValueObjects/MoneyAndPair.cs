using System.Text.Json.Serialization;
using Aurora.Domain.Common;

namespace Aurora.Domain.ValueObjects;

public readonly record struct CurrencyPair
{
    public CurrencyCode Base { get; }
    public CurrencyCode Quote { get; }

    public bool IsIdentity => Base == Quote;

    [JsonConstructor]
    public CurrencyPair(CurrencyCode @base, CurrencyCode quote)
    {
        if (string.IsNullOrEmpty(@base.Value) || string.IsNullOrEmpty(quote.Value))
        {
            throw new DomainException("invalid_currency_code", "Currency pair requires initialized currency codes.");
        }

        Base = @base;
        Quote = quote;
    }

    public CurrencyPair Inverse() => new(Quote, Base);

    public override string ToString() => $"{Base}/{Quote}";
}

public readonly record struct Money
{
    public const decimal MaxMonetaryAmount = 1_000_000_000_000m; // 10^12
    public const decimal MinConvertibleAmount = 0.0001m;

    public decimal Amount { get; }
    public CurrencyCode Currency { get; }

    [JsonConstructor]
    public Money(decimal amount, CurrencyCode currency)
    {
        if (string.IsNullOrEmpty(currency.Value))
        {
            throw new DomainException("invalid_currency_code", "Money requires a valid currency code.");
        }

        if (amount < 0m)
        {
            throw new DomainException("invalid_amount", "Monetary amount cannot be negative.");
        }

        if (amount > MaxMonetaryAmount)
        {
            throw new DomainException("amount_overflow", $"Monetary amount exceeds maximum supported limit ({MaxMonetaryAmount}).");
        }

        Iso4217Catalog.GetRequired(currency);
        Amount = amount;
        Currency = currency;
    }

    public static Money ForConversionInput(decimal amount, CurrencyCode currency)
    {
        if (amount <= 0m)
        {
            throw new DomainException("invalid_amount", "Conversion amount must be strictly greater than zero.");
        }

        if (amount < MinConvertibleAmount)
        {
            throw new DomainException("invalid_amount", $"Conversion amount must be at least {MinConvertibleAmount}.");
        }

        if (amount > MaxMonetaryAmount)
        {
            throw new DomainException("amount_overflow", $"Conversion amount cannot exceed {MaxMonetaryAmount}.");
        }

        return new Money(amount, currency);
    }

    public Money RoundToCurrency(MidpointRounding rounding = MidpointRounding.ToEven)
    {
        var minorUnits = Iso4217Catalog.GetMinorUnits(Currency);
        var rounded = decimal.Round(Amount, minorUnits, rounding);
        return new Money(rounded, Currency);
    }
}
