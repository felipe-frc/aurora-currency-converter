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
        var result = FinancialCalculatorsEngine.CalculateCompoundInterest(
            initialPrincipal, monthlyContribution, annualRatePercent, RatePeriodicity.Annual, months);

        return new CompoundSimulationResult(
            result.InitialPrincipal,
            result.MonthlyContribution,
            result.FinalBalance,
            result.TotalContributed,
            result.TotalInterest,
            months);
    }
}
