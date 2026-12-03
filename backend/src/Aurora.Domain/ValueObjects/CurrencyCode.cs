using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Aurora.Domain.Common;

namespace Aurora.Domain.ValueObjects;

public readonly record struct CurrencyCode
{
    private static readonly Regex IsoCodeRegex = new("^[A-Z]{3}$", RegexOptions.Compiled);

    public string Value { get; }

    [JsonConstructor]
    public CurrencyCode(string value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            throw new DomainException("invalid_currency_code", "Currency code cannot be empty.");
        }

        var normalized = value.Trim().ToUpperInvariant();
        if (!IsoCodeRegex.IsMatch(normalized))
        {
            throw new DomainException(
                "invalid_currency_code",
                $"Currency code '{value}' must be a 3-letter ISO 4217 alphabetic code.");
        }

        Value = normalized;
    }

    public static CurrencyCode Parse(string value) => new(value);

    public static bool TryParse(string? value, out CurrencyCode result)
    {
        if (!string.IsNullOrWhiteSpace(value))
        {
            var normalized = value.Trim().ToUpperInvariant();
            if (IsoCodeRegex.IsMatch(normalized))
            {
                result = new CurrencyCode(normalized);
                return true;
            }
        }

        result = default;
        return false;
    }

    public override string ToString() => Value ?? string.Empty;
}
