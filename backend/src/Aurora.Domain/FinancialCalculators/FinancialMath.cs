using Aurora.Domain.Common;

namespace Aurora.Domain.FinancialCalculators;

/// <summary>Decimal compounding; fractional powers use a bounded root, never binary floating point.</summary>
internal static class FinancialMath
{
    public static decimal Pow(decimal value, int exponent)
    {
        try
        {
            var result = 1m;
            while (exponent > 0)
            {
                if ((exponent & 1) != 0) result = checked(result * value);
                exponent >>= 1;
                if (exponent > 0) value = checked(value * value);
            }
            return result;
        }
        catch (OverflowException)
        {
            throw new DomainException("amount_overflow", "Compounding exceeds the supported decimal range.");
        }
    }

    public static decimal Root(decimal value, int degree)
    {
        if (value <= 0m || degree < 1)
            throw new DomainException("invalid_rate", "Compounding requires a positive factor and degree.");
        var low = Math.Min(value, 1m);
        var high = Math.Max(value, 1m);
        for (var i = 0; i < 120 && high - low > 0.00000000000000000000000001m; i++)
        {
            var mid = low + (high - low) / 2m;
            // Compare without allowing exploratory powers to overflow.
            var power = 1m;
            for (var n = 0; n < degree; n++)
            {
                if (mid > 1m && power > value / mid) { power = value + 1m; break; }
                power *= mid;
            }
            if (power > value) high = mid;
            else low = mid;
        }
        return low + (high - low) / 2m;
    }
}
