using Aurora.Domain.Common;
using Aurora.Domain.ValueObjects;

namespace Aurora.Domain.FinancialCalculators;

public enum RatePeriodicity
{
    Annual,
    Monthly,
}

public enum ContributionTiming
{
    EndOfPeriod,
    BeginningOfPeriod,
}

public enum FixedIncomeType
{
    Prefixed,
    PostFixedCdi,
    InflationLinked,
}

public enum FixedIncomeTaxRegime
{
    BrazilRegressiveIr,
    Exempt,
    Custom,
}

public sealed record EvolutionPoint(
    int Month,
    decimal TotalContributed,
    decimal AccumulatedInterest,
    decimal Balance);

public sealed record CompoundInterestDetailedResult(
    Money InitialPrincipal,
    Money MonthlyContribution,
    decimal EffectiveAnnualRatePercent,
    decimal EffectiveMonthlyRatePercent,
    int Months,
    Money TotalContributed,
    Money TotalInterest,
    Money FinalBalance,
    IReadOnlyList<EvolutionPoint> Evolution,
    string MethodologyNote);

public sealed record FixedIncomeSimulationInput(
    string Label,
    FixedIncomeType ProductType,
    Money InitialPrincipal,
    Money MonthlyContribution,
    int Months,
    decimal RatePercent,
    decimal? BenchmarkAnnualRatePercent,
    decimal? AnnualInflationRatePercent,
    FixedIncomeTaxRegime TaxRegime,
    decimal? CustomTaxRatePercent,
    decimal AnnualFeePercent);

public sealed record FixedIncomeSimulationResult(
    string Label,
    FixedIncomeType ProductType,
    Money InitialPrincipal,
    Money MonthlyContribution,
    int Months,
    int ApproximateDays,
    decimal EffectiveGrossAnnualRatePercent,
    decimal AppliedTaxRatePercent,
    Money TotalContributed,
    Money GrossFinalBalance,
    Money GrossInterest,
    Money EstimatedTax,
    Money EstimatedFees,
    Money NetFinalBalance,
    Money NetInterest,
    decimal GrossReturnPercent,
    decimal NetReturnPercent,
    IReadOnlyList<EvolutionPoint> Evolution,
    string MethodologyNote);

public sealed record InflationPeriodPoint(
    DateOnly ReferenceDate,
    decimal MonthlyRatePercent,
    decimal AccumulatedFactor,
    decimal CorrectedAmount);

public sealed record InflationCorrectionResult(
    Money OriginalAmount,
    Money CorrectedAmount,
    decimal AccumulatedInflationPercent,
    decimal PurchasingPowerRemainingPercent,
    DateOnly StartDate,
    DateOnly EndDate,
    int MonthsCount,
    string SourceProvider,
    IReadOnlyList<InflationPeriodPoint> Series,
    string MethodologyNote);

public sealed record RealReturnResult(
    decimal NominalReturnPercent,
    decimal InflationPercent,
    decimal RealReturnPercent,
    string Formula,
    string MethodologyNote);

public sealed record InternationalPurchaseResult(
    Money ForeignAmount,
    CurrencyCode TargetCurrency,
    decimal BaseExchangeRate,
    decimal SpreadPercent,
    decimal EffectiveRateWithSpread,
    Money BaseConvertedAmount,
    Money SpreadCost,
    Money FeeCost,
    decimal TaxPercent,
    Money TaxCost,
    Money TotalCost,
    decimal AllInEffectiveRate,
    string MethodologyNote);

public sealed record InvestmentComparisonResult(
    IReadOnlyList<FixedIncomeSimulationResult> Scenarios,
    string BestNetScenarioLabel,
    string MethodologyNote);

public static class FinancialCalculatorsEngine
{
    public const int MaxMonths = 1200;
    public const int MaxComparisonScenarios = 5;

    public static CompoundInterestDetailedResult CalculateCompoundInterest(
        Money initialPrincipal,
        Money monthlyContribution,
        decimal ratePercent,
        RatePeriodicity ratePeriodicity,
        int months,
        ContributionTiming contributionTiming = ContributionTiming.EndOfPeriod)
    {
        if (initialPrincipal.Currency != monthlyContribution.Currency)
        {
            throw new DomainException("currency_mismatch", "Principal and contribution currencies must match.");
        }

        if (months <= 0 || months > MaxMonths)
        {
            throw new DomainException("invalid_period", $"Simulation period must be between 1 and {MaxMonths} months.");
        }

        if (ratePercent < 0m || ratePercent > 10_000m)
        {
            throw new DomainException("invalid_rate", "Rate percent must be between 0 and 10,000.");
        }

        decimal monthlyRate;
        decimal annualRate;
        if (ratePeriodicity == RatePeriodicity.Annual)
        {
            annualRate = ratePercent;
            monthlyRate = ratePercent == 0m
                ? 0m
                : (decimal)(Math.Pow(1.0 + ((double)ratePercent / 100.0), 1.0 / 12.0) - 1.0);
        }
        else
        {
            monthlyRate = ratePercent / 100m;
            annualRate = ratePercent == 0m
                ? 0m
                : (decimal)((Math.Pow(1.0 + (double)monthlyRate, 12.0) - 1.0) * 100.0);
        }

        var currency = initialPrincipal.Currency;
        var minorUnits = Iso4217Catalog.GetMinorUnits(currency);
        var evolution = new List<EvolutionPoint>(months + 1)
        {
            new(0, decimal.Round(initialPrincipal.Amount, minorUnits, MidpointRounding.ToEven), 0m, decimal.Round(initialPrincipal.Amount, minorUnits, MidpointRounding.ToEven)),
        };

        var balance = initialPrincipal.Amount;
        var contributed = initialPrincipal.Amount;

        for (var m = 1; m <= months; m++)
        {
            balance = contributionTiming == ContributionTiming.BeginningOfPeriod
                ? checked((balance + monthlyContribution.Amount) * (1m + monthlyRate))
                : checked((balance * (1m + monthlyRate)) + monthlyContribution.Amount);
            contributed = checked(contributed + monthlyContribution.Amount);

            if (balance > Money.MaxMonetaryAmount)
            {
                throw new DomainException("amount_overflow", "Projected balance exceeded maximum supported amount.");
            }

            var roundedBalance = decimal.Round(balance, minorUnits, MidpointRounding.ToEven);
            var roundedContributed = decimal.Round(contributed, minorUnits, MidpointRounding.ToEven);
            var interest = Math.Max(0m, roundedBalance - roundedContributed);
            evolution.Add(new EvolutionPoint(m, roundedContributed, interest, roundedBalance));
        }

        var finalMoney = new Money(balance, currency).RoundToCurrency();
        var contributedMoney = new Money(contributed, currency).RoundToCurrency();
        var totalInterest = new Money(Math.Max(0m, finalMoney.Amount - contributedMoney.Amount), currency).RoundToCurrency();

        var timingText = contributionTiming == ContributionTiming.BeginningOfPeriod
            ? "beginning-of-period"
            : "end-of-period";

        return new CompoundInterestDetailedResult(
            initialPrincipal.RoundToCurrency(),
            monthlyContribution.RoundToCurrency(),
            decimal.Round(annualRate, 4, MidpointRounding.ToEven),
            decimal.Round(monthlyRate * 100m, 6, MidpointRounding.ToEven),
            months,
            contributedMoney,
            totalInterest,
            finalMoney,
            evolution,
            $"Simulated projection using compound interest with monthly capitalization and {timingText} contributions. Not a guaranteed return.");
    }

    public static FixedIncomeSimulationResult SimulateFixedIncome(FixedIncomeSimulationInput input)
    {
        if (string.IsNullOrWhiteSpace(input.Label))
        {
            throw new DomainException("invalid_label", "Scenario label is required.");
        }

        if (input.AnnualFeePercent < 0m || input.AnnualFeePercent > 50m)
        {
            throw new DomainException("invalid_fee", "Annual fee percent must be between 0 and 50.");
        }

        var grossAnnualRate = input.ProductType switch
        {
            FixedIncomeType.Prefixed => input.RatePercent,
            FixedIncomeType.PostFixedCdi => CalculateCdiEffectiveAnnualRate(input.RatePercent, input.BenchmarkAnnualRatePercent),
            FixedIncomeType.InflationLinked => CalculateInflationLinkedAnnualRate(input.RatePercent, input.AnnualInflationRatePercent),
            _ => throw new DomainException("invalid_product_type", "Unsupported fixed income product type."),
        };

        if (grossAnnualRate < 0m || grossAnnualRate > 10_000m)
        {
            throw new DomainException("invalid_rate", "Derived annual rate must be between 0 and 10,000%.");
        }

        var grossCompound = CalculateCompoundInterest(
            input.InitialPrincipal,
            input.MonthlyContribution,
            grossAnnualRate,
            RatePeriodicity.Annual,
            input.Months);

        var currency = input.InitialPrincipal.Currency;
        var minorUnits = Iso4217Catalog.GetMinorUnits(currency);

        IReadOnlyList<EvolutionPoint> afterFeeEvolution;
        decimal afterFeeFinalRaw;
        if (input.AnnualFeePercent == 0m)
        {
            afterFeeEvolution = grossCompound.Evolution;
            afterFeeFinalRaw = grossCompound.FinalBalance.Amount;
        }
        else
        {
            var monthlyGrossRate = grossAnnualRate == 0m
                ? 0m
                : (decimal)(Math.Pow(1.0 + ((double)grossAnnualRate / 100.0), 1.0 / 12.0) - 1.0);
            var monthlyFeeRate = (decimal)(1.0 - Math.Pow(1.0 - ((double)input.AnnualFeePercent / 100.0), 1.0 / 12.0));

            var evolution = new List<EvolutionPoint>(input.Months + 1)
            {
                new(0, decimal.Round(input.InitialPrincipal.Amount, minorUnits, MidpointRounding.ToEven), 0m, decimal.Round(input.InitialPrincipal.Amount, minorUnits, MidpointRounding.ToEven)),
            };

            var balance = input.InitialPrincipal.Amount;
            var contributed = input.InitialPrincipal.Amount;
            for (var m = 1; m <= input.Months; m++)
            {
                var afterYield = checked(balance * (1m + monthlyGrossRate));
                var afterFee = checked(afterYield * (1m - monthlyFeeRate));
                balance = checked(Math.Max(0m, afterFee) + input.MonthlyContribution.Amount);
                contributed = checked(contributed + input.MonthlyContribution.Amount);

                if (balance > Money.MaxMonetaryAmount)
                {
                    throw new DomainException("amount_overflow", "Projected fixed-income balance exceeded maximum supported amount.");
                }

                var roundedBalance = decimal.Round(balance, minorUnits, MidpointRounding.ToEven);
                var roundedContributed = decimal.Round(contributed, minorUnits, MidpointRounding.ToEven);
                evolution.Add(new EvolutionPoint(m, roundedContributed, roundedBalance - roundedContributed, roundedBalance));
            }

            afterFeeEvolution = evolution;
            afterFeeFinalRaw = balance;
        }

        var afterFeeBalanceMoney = new Money(afterFeeFinalRaw, currency).RoundToCurrency();
        var feesAmount = Math.Max(0m, grossCompound.FinalBalance.Amount - afterFeeBalanceMoney.Amount);
        var feesMoney = new Money(feesAmount, currency).RoundToCurrency();

        var approxDays = input.Months * 30;
        var taxRatePercent = ResolveTaxRatePercent(input.TaxRegime, approxDays, input.CustomTaxRatePercent);
        var taxableGain = Math.Max(0m, afterFeeBalanceMoney.Amount - grossCompound.TotalContributed.Amount);
        var taxAmount = taxableGain * (taxRatePercent / 100m);
        var taxMoney = new Money(taxAmount, currency).RoundToCurrency();

        var netBalanceAmount = Math.Max(0m, afterFeeBalanceMoney.Amount - taxMoney.Amount);
        var netBalance = new Money(netBalanceAmount, currency).RoundToCurrency();
        var netGainRaw = netBalance.Amount - grossCompound.TotalContributed.Amount;
        var netInterest = new Money(Math.Max(0m, netGainRaw), currency).RoundToCurrency();

        var grossReturnPercent = grossCompound.TotalContributed.Amount > 0m
            ? decimal.Round((grossCompound.TotalInterest.Amount / grossCompound.TotalContributed.Amount) * 100m, 4, MidpointRounding.ToEven)
            : 0m;

        var netReturnPercent = grossCompound.TotalContributed.Amount > 0m
            ? decimal.Round((netGainRaw / grossCompound.TotalContributed.Amount) * 100m, 4, MidpointRounding.ToEven)
            : 0m;

        return new FixedIncomeSimulationResult(
            input.Label.Trim(),
            input.ProductType,
            grossCompound.InitialPrincipal,
            grossCompound.MonthlyContribution,
            input.Months,
            approxDays,
            decimal.Round(grossAnnualRate, 4, MidpointRounding.ToEven),
            decimal.Round(taxRatePercent, 4, MidpointRounding.ToEven),
            grossCompound.TotalContributed,
            grossCompound.FinalBalance,
            grossCompound.TotalInterest,
            taxMoney,
            feesMoney,
            netBalance,
            netInterest,
            grossReturnPercent,
            netReturnPercent,
            afterFeeEvolution,
            "Simulated fixed-income projection. Brazil regressive IR table (Lei 11.033/2004: 22.5% <=180d, 20% 181-360d, 17.5% 361-720d, 15% >720d) applied over approximate calendar days (months * 30). Annual custody/admin fees are deducted directly from balance even if they exceed gross yield. Not investment advice.");
    }

    public static InflationCorrectionResult CalculateInflationCorrection(
        Money originalAmount,
        IReadOnlyList<(DateOnly ReferenceDate, decimal MonthlyRatePercent)> monthlyObservations,
        string sourceProvider)
    {
        if (originalAmount.Amount <= 0m)
        {
            throw new DomainException("invalid_amount", "Amount to correct must be greater than zero.");
        }

        if (monthlyObservations is null || monthlyObservations.Count == 0)
        {
            throw new DomainException("insufficient_inflation_data", "At least one official monthly inflation observation is required.");
        }

        var ordered = monthlyObservations
            .OrderBy(o => o.ReferenceDate)
            .ToArray();

        var minorUnits = Iso4217Catalog.GetMinorUnits(originalAmount.Currency);
        var factor = 1m;
        var series = new List<InflationPeriodPoint>(ordered.Length);

        foreach (var obs in ordered)
        {
            var step = 1m + (obs.MonthlyRatePercent / 100m);
            if (step <= 0m)
            {
                throw new DomainException("invalid_inflation_rate", "Monthly inflation observation produced non-positive compounding factor.");
            }

            factor = checked(factor * step);
            var correctedAtPoint = decimal.Round(originalAmount.Amount * factor, minorUnits, MidpointRounding.ToEven);
            series.Add(new InflationPeriodPoint(
                obs.ReferenceDate,
                obs.MonthlyRatePercent,
                decimal.Round(factor, 8, MidpointRounding.ToEven),
                correctedAtPoint));
        }

        var correctedMoney = new Money(originalAmount.Amount * factor, originalAmount.Currency).RoundToCurrency();
        var accumulatedPercent = decimal.Round((factor - 1m) * 100m, 4, MidpointRounding.ToEven);
        var purchasingPowerRemaining = decimal.Round((1m / factor) * 100m, 4, MidpointRounding.ToEven);

        return new InflationCorrectionResult(
            originalAmount.RoundToCurrency(),
            correctedMoney,
            accumulatedPercent,
            purchasingPowerRemaining,
            ordered[0].ReferenceDate,
            ordered[^1].ReferenceDate,
            ordered.Length,
            sourceProvider,
            series,
            "Monetary correction compounded from official monthly IPCA observations: Product(1 + ipca_m / 100).");
    }

    public static RealReturnResult CalculateRealReturn(decimal nominalReturnPercent, decimal inflationPercent)
    {
        if (nominalReturnPercent <= -100m || nominalReturnPercent > 100_000m)
        {
            throw new DomainException("invalid_rate", "Nominal return percent must be greater than -100% and at most 100,000%.");
        }

        if (inflationPercent <= -100m || inflationPercent > 100_000m)
        {
            throw new DomainException("invalid_rate", "Inflation percent must be greater than -100% and at most 100,000%.");
        }

        var nominalFactor = 1m + (nominalReturnPercent / 100m);
        var inflationFactor = 1m + (inflationPercent / 100m);
        var realRate = ((nominalFactor / inflationFactor) - 1m) * 100m;

        return new RealReturnResult(
            decimal.Round(nominalReturnPercent, 4, MidpointRounding.ToEven),
            decimal.Round(inflationPercent, 4, MidpointRounding.ToEven),
            decimal.Round(realRate, 4, MidpointRounding.ToEven),
            "r_real = ((1 + r_nominal) / (1 + inflation)) - 1",
            "Exact Fisher equation applied over compatible period rates (both annual or both accumulated over the same horizon).");
    }

    public static InternationalPurchaseResult CalculateInternationalPurchase(
        Money foreignAmount,
        CurrencyCode targetCurrency,
        decimal baseExchangeRate,
        decimal spreadPercent,
        decimal fixedFeeInTargetCurrency,
        decimal percentageFeePercent,
        decimal taxPercent)
    {
        if (foreignAmount.Amount <= 0m)
        {
            throw new DomainException("invalid_amount", "Foreign purchase amount must be greater than zero.");
        }

        if (baseExchangeRate <= 0m || baseExchangeRate > 1_000_000_000m)
        {
            throw new DomainException("invalid_rate", "Base exchange rate must be positive.");
        }

        if (spreadPercent < 0m || spreadPercent > 100m)
        {
            throw new DomainException("invalid_spread", "Spread percent must be between 0 and 100.");
        }

        if (fixedFeeInTargetCurrency < 0m || percentageFeePercent < 0m || percentageFeePercent > 100m)
        {
            throw new DomainException("invalid_fee", "Fees must be non-negative and percentage fee at most 100%.");
        }

        if (taxPercent < 0m || taxPercent > 100m)
        {
            throw new DomainException("invalid_tax", "Tax percent must be between 0 and 100.");
        }

        var effectiveRateWithSpread = checked(baseExchangeRate * (1m + (spreadPercent / 100m)));
        var baseConvertedRaw = checked(foreignAmount.Amount * baseExchangeRate);
        var convertedWithSpreadRaw = checked(foreignAmount.Amount * effectiveRateWithSpread);
        var spreadCostRaw = Math.Max(0m, convertedWithSpreadRaw - baseConvertedRaw);
        var feeCostRaw = checked(fixedFeeInTargetCurrency + (convertedWithSpreadRaw * (percentageFeePercent / 100m)));
        var taxCostRaw = checked(convertedWithSpreadRaw * (taxPercent / 100m));
        var totalCostRaw = checked(convertedWithSpreadRaw + feeCostRaw + taxCostRaw);

        if (totalCostRaw > Money.MaxMonetaryAmount)
        {
            throw new DomainException("amount_overflow", "Total international purchase cost exceeded maximum supported amount.");
        }

        var baseConverted = new Money(baseConvertedRaw, targetCurrency).RoundToCurrency();
        var spreadCost = new Money(spreadCostRaw, targetCurrency).RoundToCurrency();
        var feeCost = new Money(feeCostRaw, targetCurrency).RoundToCurrency();
        var taxCost = new Money(taxCostRaw, targetCurrency).RoundToCurrency();
        var totalCost = new Money(totalCostRaw, targetCurrency).RoundToCurrency();
        var allInRate = decimal.Round(totalCostRaw / foreignAmount.Amount, 6, MidpointRounding.ToEven);

        return new InternationalPurchaseResult(
            foreignAmount.RoundToCurrency(),
            targetCurrency,
            decimal.Round(baseExchangeRate, 6, MidpointRounding.ToEven),
            decimal.Round(spreadPercent, 4, MidpointRounding.ToEven),
            decimal.Round(effectiveRateWithSpread, 6, MidpointRounding.ToEven),
            baseConverted,
            spreadCost,
            feeCost,
            decimal.Round(taxPercent, 4, MidpointRounding.ToEven),
            taxCost,
            totalCost,
            allInRate,
            "Estimated international purchase cost using explicit spread, fee, and tax parameters. Verify card issuer spread and current statutory tax rate before transacting.");
    }

    public static InvestmentComparisonResult CompareInvestments(IReadOnlyList<FixedIncomeSimulationInput> scenarios)
    {
        if (scenarios is null || scenarios.Count < 2 || scenarios.Count > MaxComparisonScenarios)
        {
            throw new DomainException("invalid_comparison", $"Provide between 2 and {MaxComparisonScenarios} scenarios to compare.");
        }

        var results = scenarios.Select(SimulateFixedIncome).ToArray();
        var best = results.OrderByDescending(r => r.NetFinalBalance.Amount).First();

        return new InvestmentComparisonResult(
            results,
            best.Label,
            "Side-by-side simulated comparison based solely on user-supplied parameters. Past or projected rates do not guarantee future returns.");
    }

    private static decimal CalculateCdiEffectiveAnnualRate(decimal cdiPercentageOfBenchmark, decimal? benchmarkAnnualRatePercent)
    {
        if (benchmarkAnnualRatePercent is null || benchmarkAnnualRatePercent < 0m)
        {
            throw new DomainException("missing_benchmark", "Benchmark annual CDI rate percent is required for post-fixed CDI simulations.");
        }

        return benchmarkAnnualRatePercent.Value * (cdiPercentageOfBenchmark / 100m);
    }

    private static decimal CalculateInflationLinkedAnnualRate(decimal realSpreadPercent, decimal? annualInflationRatePercent)
    {
        if (annualInflationRatePercent is null || annualInflationRatePercent <= -100m)
        {
            throw new DomainException("missing_inflation", "Expected annual inflation rate percent is required for inflation-linked simulations.");
        }

        var combined = ((1m + (annualInflationRatePercent.Value / 100m)) * (1m + (realSpreadPercent / 100m))) - 1m;
        return combined * 100m;
    }

    private static decimal ResolveTaxRatePercent(FixedIncomeTaxRegime regime, int approxDays, decimal? customTaxRatePercent) =>
        regime switch
        {
            FixedIncomeTaxRegime.Exempt => 0m,
            FixedIncomeTaxRegime.BrazilRegressiveIr => approxDays switch
            {
                <= 180 => 22.5m,
                <= 360 => 20.0m,
                <= 720 => 17.5m,
                _ => 15.0m,
            },
            FixedIncomeTaxRegime.Custom => customTaxRatePercent is >= 0m and <= 100m
                ? customTaxRatePercent.Value
                : throw new DomainException("invalid_tax", "Custom tax rate percent must be between 0 and 100."),
            _ => throw new DomainException("invalid_tax_regime", "Unsupported tax regime."),
        };
}
