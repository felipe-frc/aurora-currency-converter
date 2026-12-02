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
        int months)
    {
        var currency = CurrencyCode.Parse(currencyCode);
        return FinancialCalculatorsEngine.CalculateCompoundInterest(
            new Money(initialPrincipal, currency),
            new Money(monthlyContribution, currency),
            ratePercent,
            ratePeriodicity,
            months);
    }

    public FixedIncomeSimulationResult SimulateFixedIncome(FixedIncomeSimulationInput input) =>
        FinancialCalculatorsEngine.SimulateFixedIncome(input);

    public InvestmentComparisonResult CompareInvestments(IReadOnlyList<FixedIncomeSimulationInput> scenarios) =>
        FinancialCalculatorsEngine.CompareInvestments(scenarios);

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
        var history = await _economicIndicatorService.GetIndicatorHistoryAsync(
            "BR_IPCA_MONTHLY",
            startDate,
            endDate,
            page: 1,
            pageSize: 200,
            cancellationToken);

        if (history.Points.Count == 0)
        {
            throw new DomainException("insufficient_inflation_data", "Official IPCA monthly series has no observations for the requested period.");
        }

        var observations = history.Points
            .Select(p => (p.ReferenceDate, p.Value))
            .ToArray();

        return FinancialCalculatorsEngine.CalculateInflationCorrection(
            new Money(amount, currency),
            observations,
            history.Provider);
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
