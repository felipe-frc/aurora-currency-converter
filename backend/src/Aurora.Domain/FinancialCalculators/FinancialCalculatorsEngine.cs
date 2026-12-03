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
    decimal AnnualFeePercent,
    DateOnly? StartDate = null,
    DateOnly? RedemptionDate = null,
    ContributionTiming ContributionTiming = ContributionTiming.EndOfPeriod,
    IReadOnlyList<DatedContribution>? Contributions = null,
    FixedIncomeInstrument Instrument = FixedIncomeInstrument.Custom,
    bool ApplyIof = true);

public sealed record DatedContribution(DateOnly Date, decimal Amount);

public sealed record FixedIncomeLotResult(
    DateOnly ApplicationDate, int HoldingDays, decimal Principal, decimal GrossInterest,
    decimal Fees, decimal TaxableGain, decimal TaxRatePercent, decimal IncomeTax,
    decimal Iof, decimal NetInterest, decimal NetBalance);

public sealed record FixedIncomeSimulationResult(
    string Label,
    FixedIncomeType ProductType,
    Money InitialPrincipal,
    Money MonthlyContribution,
    int Months,
    int CalendarDays,
    decimal EffectiveGrossAnnualRatePercent,
    decimal AppliedTaxRatePercent,
    Money TotalContributed,
    Money GrossFinalBalance,
    Money GrossInterest,
    Money EstimatedTax,
    Money EstimatedFees,
    Money NetFinalBalance,
    decimal NetInterest,
    decimal GrossReturnPercent,
    decimal NetReturnPercent,
    IReadOnlyList<EvolutionPoint> Evolution,
    string MethodologyNote,
    DateOnly StartDate,
    DateOnly RedemptionDate,
    Money EstimatedIof,
    IReadOnlyList<FixedIncomeLotResult> Lots);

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
        if (!Enum.IsDefined(ratePeriodicity) || !Enum.IsDefined(contributionTiming))
            throw new DomainException("invalid_rate", "Unsupported periodicity or contribution timing.");

        decimal monthlyRate;
        decimal annualRate;
        if (ratePeriodicity == RatePeriodicity.Annual)
        {
            annualRate = ratePercent;
            monthlyRate = ratePercent == 0m
                ? 0m
                : FinancialMath.Root(1m + ratePercent / 100m, 12) - 1m;
        }
        else
        {
            monthlyRate = ratePercent / 100m;
            annualRate = ratePercent == 0m
                ? 0m
                : (FinancialMath.Pow(1m + monthlyRate, 12) - 1m) * 100m;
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
        if (string.IsNullOrWhiteSpace(input.Label) || input.Label.Length > 120)
            throw new DomainException("invalid_label", "Scenario label must contain 1 to 120 characters.");
        if (input.Months is < 1 or > MaxMonths)
            throw new DomainException("invalid_period", $"Term must contain 1 to {MaxMonths} months.");
        if (input.InitialPrincipal.Currency != input.MonthlyContribution.Currency)
            throw new DomainException("currency_mismatch", "Principal and contribution currencies must match.");
        if (!Enum.IsDefined(input.ContributionTiming))
            throw new DomainException("invalid_contribution_timing", "Unsupported contribution timing.");
        if (input.AnnualFeePercent is < 0m or > 50m)
            throw new DomainException("invalid_fee", "Annual fee must be between 0 and 50%.");
        if (input.RatePercent is < 0m or > 10_000m)
            throw new DomainException("invalid_rate", "Rate must be between 0 and 10,000%.");
        FixedIncomeTaxPolicy.Validate(input);
        var minor = Iso4217Catalog.GetMinorUnits(input.InitialPrincipal.Currency);
        if (decimal.Round(input.InitialPrincipal.Amount, minor) != input.InitialPrincipal.Amount ||
            decimal.Round(input.MonthlyContribution.Amount, minor) != input.MonthlyContribution.Amount)
            throw new DomainException("invalid_amount", "Deposit amounts must respect the currency minor units.");

        var start = input.StartDate ?? throw new DomainException("missing_start_date", "An effective start date is required.");
        if (start.Year < 2005 || start.Year > 9999 - 101)
            throw new DomainException("invalid_date_range", "Start date is outside the supported tax/calendar range.");
        var redemption = input.RedemptionDate ?? start.AddMonths(input.Months);
        if (redemption <= start || redemption > start.AddMonths(input.Months))
            throw new DomainException("invalid_date_range", "Redemption must follow start and be within the supplied monthly horizon.");
        if (input.Contributions is { Count: > MaxMonths } || input.Contributions is not null && input.MonthlyContribution.Amount != 0m)
            throw new DomainException("invalid_contributions", "Use either a monthly amount or at most 1200 dated contributions.");

        var annual = input.ProductType switch
        {
            FixedIncomeType.Prefixed => input.RatePercent,
            FixedIncomeType.PostFixedCdi => CalculateCdiEffectiveAnnualRate(input.RatePercent, input.BenchmarkAnnualRatePercent),
            FixedIncomeType.InflationLinked => CalculateInflationLinkedAnnualRate(input.RatePercent, input.AnnualInflationRatePercent),
            _ => throw new DomainException("invalid_product_type", "Unsupported indexation."),
        };
        if (annual is < 0m or > 10_000m)
            throw new DomainException("invalid_rate", "Derived annual effective rate must be between 0 and 10,000%.");
        var dailyFactor = FinancialMath.Root(1m + annual / 100m, 365);
        var deposits = new List<DatedContribution> { new(start, input.InitialPrincipal.Amount) };
        if (input.Contributions is not null)
        {
            foreach (var contribution in input.Contributions)
            {
                if (contribution is null || contribution.Date < start || contribution.Date > redemption || contribution.Amount < 0m || contribution.Amount > Money.MaxMonetaryAmount || decimal.Round(contribution.Amount, minor) != contribution.Amount)
                    throw new DomainException("invalid_contributions", "Contribution date/amount is outside the simulation range.");
                deposits.Add(contribution);
            }
        }
        else if (input.MonthlyContribution.Amount > 0m)
        {
            for (var m = 0; m < input.Months; m++)
            {
                var date = start.AddMonths(m + (input.ContributionTiming == ContributionTiming.EndOfPeriod ? 1 : 0));
                if (date <= redemption) deposits.Add(new(date, input.MonthlyContribution.Amount));
            }
        }
        deposits = deposits.OrderBy(d => d.Date).ToList();
        var currency = input.InitialPrincipal.Currency;
        decimal Round(decimal amount) => decimal.Round(amount, minor, MidpointRounding.ToEven);

        FixedIncomeLotResult Evaluate(DatedContribution deposit, DateOnly date)
        {
            var days = date.DayNumber - deposit.Date.DayNumber;
            var factor = deposit.Amount == 0m ? 1m : FinancialMath.Pow(dailyFactor, days);
            if (deposit.Amount > 0m && factor > Money.MaxMonetaryAmount / deposit.Amount)
                throw new DomainException("amount_overflow", "Projected balance exceeds the supported amount.");
            // Each lot settles independently to currency precision before withholding taxes.
            var gross = Round(deposit.Amount * factor);
            if (gross > Money.MaxMonetaryAmount)
                throw new DomainException("amount_overflow", "Projected balance exceeds the supported amount.");
            var gain = gross - deposit.Amount;
            // Custody approximation: daily opening gross balance, ACT/365F, paid on redemption.
            // Fees are not subtracted from the statutory IR base (Treasury/CDB).
            var balanceDays = dailyFactor == 1m ? days : (factor - 1m) / (dailyFactor - 1m);
            var fees = Round(deposit.Amount * (input.AnnualFeePercent / 100m / 365m) * balanceDays);
            var iofRate = input.ApplyIof && input.TaxRegime != FixedIncomeTaxRegime.Exempt
                ? FixedIncomeTaxPolicy.IofPercent(days) : 0m;
            var iof = Round(Math.Max(0m, gain) * iofRate / 100m);
            var taxable = Math.Max(0m, gain - iof);
            var rate = FixedIncomeTaxPolicy.IncomeTaxPercent(input.TaxRegime, days, input.CustomTaxRatePercent);
            var ir = Round(taxable * rate / 100m);
            var net = Round(gross - fees - iof - ir);
            if (net < 0m)
                throw new DomainException("invalid_fee", "Accumulated fees and taxes exhaust the lot balance; reduce fee or horizon.");
            return new(deposit.Date, days, deposit.Amount, gain, fees, taxable, rate, ir, iof, net - deposit.Amount, net);
        }

        var evolution = new List<EvolutionPoint>();
        for (var m = 0; m <= input.Months; m++)
        {
            var date = start.AddMonths(m);
            if (date > redemption) date = redemption;
            var pointLots = deposits.Where(d => d.Date <= date).Select(d => Evaluate(d, date)).ToArray();
            var principal = Round(pointLots.Sum(l => l.Principal));
            var net = Round(pointLots.Sum(l => l.NetBalance));
            if (principal > Money.MaxMonetaryAmount || net > Money.MaxMonetaryAmount)
                throw new DomainException("amount_overflow", "Consolidated balance exceeds the supported amount.");
            evolution.Add(new(m, principal, net - principal, net));
            if (date == redemption) break;
        }
        var lots = deposits.Select(d => Evaluate(d, redemption)).ToArray();
        var contributed = Round(lots.Sum(l => l.Principal));
        var grossBalance = Round(lots.Sum(l => l.Principal + l.GrossInterest));
        var incomeTax = lots.Sum(l => l.IncomeTax);
        var iofTotal = lots.Sum(l => l.Iof);
        var feesTotal = Round(lots.Sum(l => l.Fees));
        // Reconcile displayed components. The final graph point uses this same settlement amount.
        var netBalance = grossBalance - incomeTax - iofTotal - feesTotal;
        var grossInterest = grossBalance - contributed;
        var netInterest = netBalance - contributed;
        evolution[^1] = evolution[^1] with { Balance = netBalance, AccumulatedInterest = netInterest };
        var totalTaxable = lots.Sum(l => l.TaxableGain);
        var effectiveTax = totalTaxable == 0m ? 0m : lots.Sum(l => l.TaxableGain * l.TaxRatePercent) / totalTaxable;
        return new(input.Label.Trim(), input.ProductType, input.InitialPrincipal.RoundToCurrency(), input.MonthlyContribution.RoundToCurrency(),
            evolution.Count - 1, redemption.DayNumber - start.DayNumber, decimal.Round(annual, 6), decimal.Round(effectiveTax, 6),
            new Money(contributed, currency), new Money(grossBalance, currency), new Money(grossInterest, currency),
            new Money(incomeTax, currency), new Money(feesTotal, currency), new Money(netBalance, currency), netInterest,
            contributed == 0m ? 0m : decimal.Round(grossInterest / contributed * 100m, 4),
            contributed == 0m ? 0m : decimal.Round(netInterest / contributed * 100m, 4), evolution,
            "Simulation for a Brazilian resident individual, single redemption, no coupons/come-cotas or mark-to-market. " +
            "Effective annual constant rates; ACT/365F calendar-day projection (leap days included). CDI percentage is applied to the equivalent 252-business-day daily rate, then annualized; calendar projection is an approximation, not an actual daily CDI path. " +
            "Monthly deposits use start.AddMonths(n), clamped to month end; explicit dated deposits replace the monthly schedule. Each lot has actual holding days, IOF before IR, and its own tax bracket. " +
            "Custody/admin fee accrues on daily opening gross balance at annual fee/365, paid at redemption and not deducted from IR base. LCI/LCA exemptions apply to resident individuals; liquidity/minimum maturity must be checked with issuer. " +
            "Net evolution assumes redemption at each point. Applied tax rate is gain-weighted, not a rate common to all lots. Rules verified 2026-12-03 (Lei 11.033/2004; Decreto 6.306/2007); future dates assume unchanged rules. Not a guaranteed return.",
            start, redemption, new Money(iofTotal, currency), lots);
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
        var first = scenarios[0];
        if (scenarios.Any(s => s.InitialPrincipal != first.InitialPrincipal || s.MonthlyContribution != first.MonthlyContribution ||
            s.Months != first.Months || s.StartDate != first.StartDate || s.RedemptionDate != first.RedemptionDate ||
            s.ContributionTiming != first.ContributionTiming || !(s.Contributions ?? []).SequenceEqual(first.Contributions ?? [])))
            throw new DomainException("incompatible_comparison", "Compare identical cash flows, currencies and dates so the highest net balance is meaningful.");
        if (results.Select(r => r.Label).Distinct(StringComparer.OrdinalIgnoreCase).Count() != results.Length)
            throw new DomainException("invalid_label", "Comparison labels must be distinct.");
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

        if (benchmarkAnnualRatePercent > 10_000m)
            throw new DomainException("invalid_rate", "Benchmark exceeds 10,000%.");
        if (cdiPercentageOfBenchmark == 100m) return benchmarkAnnualRatePercent.Value;
        var daily = FinancialMath.Root(1m + benchmarkAnnualRatePercent.Value / 100m, 252) - 1m;
        return (FinancialMath.Pow(1m + daily * cdiPercentageOfBenchmark / 100m, 252) - 1m) * 100m;
    }

    private static decimal CalculateInflationLinkedAnnualRate(decimal realSpreadPercent, decimal? annualInflationRatePercent)
    {
        if (annualInflationRatePercent is null || annualInflationRatePercent <= -100m || annualInflationRatePercent > 10_000m)
        {
            throw new DomainException("missing_inflation", "Expected annual inflation rate percent is required for inflation-linked simulations.");
        }

        var combined = ((1m + (annualInflationRatePercent.Value / 100m)) * (1m + (realSpreadPercent / 100m))) - 1m;
        return combined * 100m;
    }

}
