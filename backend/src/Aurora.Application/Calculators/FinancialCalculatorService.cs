using Aurora.Application.EconomicIndicators;
using Aurora.Application.ExchangeRates;
using Aurora.Domain.Common;
using Aurora.Domain.FinancialCalculators;
using Aurora.Domain.ValueObjects;

namespace Aurora.Application.Calculators;

public sealed class FinancialCalculatorService
{
    private readonly EconomicIndicatorService _economicIndicatorService;
    private readonly ExchangeRateService _exchangeRateService;

    public FinancialCalculatorService(
        EconomicIndicatorService economicIndicatorService,
        ExchangeRateService exchangeRateService)
    {
        _economicIndicatorService = economicIndicatorService;
        _exchangeRateService = exchangeRateService;
    }

    public CompoundInterestDetailedResult CalculateCompoundInterest(
        decimal initialPrincipal,
        decimal monthlyContribution,
        string currencyCode,
        decimal ratePercent,
        RatePeriodicity ratePeriodicity,
        int months,
        ContributionTiming contributionTiming = ContributionTiming.EndOfPeriod)
    {
        var currency = CurrencyCode.Parse(currencyCode);
        return FinancialCalculatorsEngine.CalculateCompoundInterest(
            new Money(initialPrincipal, currency),
            new Money(monthlyContribution, currency),
            ratePercent,
            ratePeriodicity,
            months,
            contributionTiming);
    }

    public FixedIncomeSimulationResult SimulateFixedIncome(FixedIncomeSimulationInput input) =>
        FinancialCalculatorsEngine.SimulateFixedIncome(WithEffectiveStart(input));

    public InvestmentComparisonResult CompareInvestments(IReadOnlyList<FixedIncomeSimulationInput> scenarios) =>
        FinancialCalculatorsEngine.CompareInvestments(scenarios.Select(WithEffectiveStart).ToArray());

    private static FixedIncomeSimulationInput WithEffectiveStart(FixedIncomeSimulationInput input) =>
        input with { StartDate = input.StartDate ?? DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTimeOffset.UtcNow, "America/Sao_Paulo").DateTime) };

    public RealReturnResult CalculateRealReturn(decimal nominalReturnPercent, decimal inflationPercent) =>
        FinancialCalculatorsEngine.CalculateRealReturn(nominalReturnPercent, inflationPercent);

    public async Task<InflationCorrectionResult> CalculateIpcaInflationCorrectionAsync(
        decimal amount,
        string currencyCode,
        DateOnly startDate,
        DateOnly endDate,
        CancellationToken cancellationToken)
    {
        if (startDate > endDate)
        {
            throw new DomainException("invalid_date_range", "Start date must be earlier than or equal to end date.");
        }

        if (endDate.DayNumber - startDate.DayNumber > 3660)
        {
            throw new DomainException("date_range_too_large", "Inflation correction range cannot exceed 10 years.");
        }

        var currency = CurrencyCode.Parse(currencyCode);
        var allPoints = new List<(DateOnly ReferenceDate, decimal Value)>();
        var expectedStartMonth = new DateOnly(startDate.Year, startDate.Month, 1);
        var expectedEndMonth = new DateOnly(endDate.Year, endDate.Month, 1);
        var page = 1;
        string providerName = "BCB/SGS";

        while (page <= 10)
        {
            var history = await _economicIndicatorService.GetIndicatorHistoryAsync(
                "BR_IPCA_MONTHLY",
                expectedStartMonth,
                expectedEndMonth,
                page: page,
                pageSize: 120,
                cancellationToken);

            providerName = history.Provider;
            allPoints.AddRange(history.Points.Select(p => (p.ReferenceDate, p.Value)));
            if (allPoints.Count >= history.TotalItems || history.Points.Count == 0)
            {
                break;
            }

            page++;
        }

        if (allPoints.Count == 0)
        {
            throw new DomainException("insufficient_inflation_data", "Official IPCA monthly series has no observations for the requested period.");
        }

        var ordered = allPoints
            .DistinctBy(p => p.ReferenceDate)
            .OrderBy(p => p.ReferenceDate)
            .ToArray();

        // Validate that the requested monthly window is covered without missing start or internal gaps
        var actualStartMonth = new DateOnly(ordered[0].ReferenceDate.Year, ordered[0].ReferenceDate.Month, 1);
        if (actualStartMonth != expectedStartMonth || ordered[^1].ReferenceDate != expectedEndMonth)
        {
            throw new DomainException(
                "incomplete_inflation_coverage",
                $"Official IPCA coverage {ordered[0].ReferenceDate:yyyy-MM-dd} to {ordered[^1].ReferenceDate:yyyy-MM-dd} does not cover every requested month ({expectedStartMonth:yyyy-MM-dd} to {expectedEndMonth:yyyy-MM-dd}). Unpublished months cannot be projected as official data.");
        }

        for (var i = 1; i < ordered.Length; i++)
        {
            var prev = ordered[i - 1].ReferenceDate;
            var curr = ordered[i].ReferenceDate;
            var monthDiff = ((curr.Year - prev.Year) * 12) + (curr.Month - prev.Month);
            if (monthDiff > 1)
            {
                throw new DomainException(
                    "incomplete_inflation_coverage",
                    $"Official IPCA series has an internal monthly gap between {prev:yyyy-MM-dd} and {curr:yyyy-MM-dd}.");
            }
        }

        return FinancialCalculatorsEngine.CalculateInflationCorrection(
            new Money(amount, currency),
            ordered,
            providerName);
    }

    public async Task<InternationalPurchaseResult> CalculateInternationalPurchaseAsync(
        decimal foreignAmount,
        string foreignCurrencyCode,
        string targetCurrencyCode,
        decimal? customExchangeRate,
        decimal spreadPercent,
        decimal fixedFee,
        decimal percentageFeePercent,
        decimal taxPercent,
        CancellationToken cancellationToken)
    {
        var foreignCurrency = CurrencyCode.Parse(foreignCurrencyCode);
        var targetCurrency = CurrencyCode.Parse(targetCurrencyCode);

        decimal baseRate;
        if (customExchangeRate.HasValue)
        {
            baseRate = customExchangeRate.Value;
        }
        else
        {
            var conversion = await _exchangeRateService.ConvertAsync(
                foreignCurrency.Value,
                targetCurrency.Value,
                1m,
                cancellationToken);
            baseRate = conversion.EffectiveRate;
        }

        return FinancialCalculatorsEngine.CalculateInternationalPurchase(
            new Money(foreignAmount, foreignCurrency),
            targetCurrency,
            baseRate,
            spreadPercent,
            fixedFee,
            percentageFeePercent,
            taxPercent);
    }
}
