using Aurora.Domain.Common;
using Aurora.Domain.ValueObjects;

namespace Aurora.Domain.FinancialCalculators;

public sealed record CompoundSimulationResult(
    Money InitialPrincipal,
    Money MonthlyContribution,
    Money FinalBalance,
    Money TotalContributed,
    Money TotalInterest,
    int Months);

public static class CompoundInterestCalculator
{
    public const int MaxMonths = 1200; // 100 years

    public static CompoundSimulationResult Simulate(
        Money initialPrincipal,
        Money monthlyContribution,
        decimal annualRatePercent,
        int months)
    {
        if (initialPrincipal.Currency != monthlyContribution.Currency)
        {
            throw new DomainException("currency_mismatch", "Principal and contribution currencies must match.");
        }

        if (months <= 0 || months > MaxMonths)
        {
            throw new DomainException("invalid_period", $"Simulation period must be between 1 and {MaxMonths} months.");
        }

        if (annualRatePercent < 0m || annualRatePercent > 10_000m)
        {
            throw new DomainException("invalid_rate", "Annual rate percent must be between 0 and 10,000.");
        }

        // Convert effective annual rate to monthly rate using double only for fractional exponent,
        // or exact zero when annualRatePercent == 0.
        var monthlyRate = annualRatePercent == 0m
            ? 0m
            : (decimal)(Math.Pow(1.0 + ((double)annualRatePercent / 100.0), 1.0 / 12.0) - 1.0);

        decimal balance = initialPrincipal.Amount;
        for (var i = 0; i < months; i++)
        {
            balance = checked((balance * (1m + monthlyRate)) + monthlyContribution.Amount);
            if (balance > Money.MaxMonetaryAmount)
            {
                throw new DomainException("amount_overflow", "Projected compound balance exceeded maximum supported amount.");
            }
        }

        var currency = initialPrincipal.Currency;
        var totalContributed = initialPrincipal.Amount + (monthlyContribution.Amount * months);
        var finalMoney = new Money(balance, currency).RoundToCurrency();
        var contributedMoney = new Money(totalContributed, currency).RoundToCurrency();
        var interestAmount = Math.Max(0m, finalMoney.Amount - contributedMoney.Amount);
        var interestMoney = new Money(interestAmount, currency).RoundToCurrency();

        return new CompoundSimulationResult(
            initialPrincipal.RoundToCurrency(),
            monthlyContribution.RoundToCurrency(),
            finalMoney,
            contributedMoney,
            interestMoney,
            months);
    }
}
