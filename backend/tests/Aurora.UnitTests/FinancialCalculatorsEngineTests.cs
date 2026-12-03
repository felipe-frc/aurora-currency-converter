using Aurora.Domain.Common;
using Aurora.Domain.FinancialCalculators;
using Aurora.Domain.ValueObjects;
using FsCheck;
using FsCheck.Fluent;
using FsCheck.Xunit;
using Xunit;

namespace Aurora.UnitTests;

public sealed class FinancialCalculatorsEngineTests
{
    [Fact]
    public void CompoundInterest_ZeroRate_EqualsPrincipalPlusContributions()
    {
        var result = FinancialCalculatorsEngine.CalculateCompoundInterest(
            new Money(1000m, CurrencyCode.Parse("BRL")),
            new Money(250m, CurrencyCode.Parse("BRL")),
            ratePercent: 0m,
            RatePeriodicity.Annual,
            months: 12);

        Assert.Equal(4000m, result.TotalContributed.Amount);
        Assert.Equal(4000m, result.FinalBalance.Amount);
        Assert.Equal(0m, result.TotalInterest.Amount);
        Assert.Equal(13, result.Evolution.Count);
    }

    [Fact]
    public void CompoundInterest_MonthlyVsAnnualRate_ProducesConsistentGrowth()
    {
        var monthly = FinancialCalculatorsEngine.CalculateCompoundInterest(
            new Money(10000m, CurrencyCode.Parse("BRL")),
            new Money(0m, CurrencyCode.Parse("BRL")),
            ratePercent: 1m,
            RatePeriodicity.Monthly,
            months: 12);

        // 10000 * (1.01)^12 = 11268.25
        Assert.Equal(11268.25m, monthly.FinalBalance.Amount);
        Assert.Equal(1268.25m, monthly.TotalInterest.Amount);
        Assert.True(monthly.EffectiveAnnualRatePercent > 12.68m && monthly.EffectiveAnnualRatePercent < 12.69m);
    }

    [Theory]
    [InlineData(6, 20.0)]
    [InlineData(12, 17.5)]
    [InlineData(24, 15.0)]
    [InlineData(36, 15.0)]
    public void FixedIncome_BrazilRegressiveIr_AppliesCorrectBracket(int months, double expectedTax)
    {
        var input = new FixedIncomeSimulationInput(
            "CDB 100% CDI",
            FixedIncomeType.PostFixedCdi,
            new Money(10000m, CurrencyCode.Parse("BRL")),
            new Money(0m, CurrencyCode.Parse("BRL")),
            months,
            RatePercent: 100m,
            BenchmarkAnnualRatePercent: 12m,
            AnnualInflationRatePercent: null,
            FixedIncomeTaxRegime.BrazilRegressiveIr,
            CustomTaxRatePercent: null,
            AnnualFeePercent: 0m, StartDate: new(2025, 1, 1));

        var res = FinancialCalculatorsEngine.SimulateFixedIncome(input);

        Assert.Equal((decimal)expectedTax, res.AppliedTaxRatePercent);
        Assert.True(res.NetFinalBalance.Amount < res.GrossFinalBalance.Amount);
        Assert.True(res.EstimatedTax.Amount > 0m);
    }

    [Fact]
    public void FixedIncome_ExemptInflationLinked_ZeroTaxAndFisherCombinedRate()
    {
        var input = new FixedIncomeSimulationInput(
            "CRI IPCA+6%",
            FixedIncomeType.InflationLinked,
            new Money(5000m, CurrencyCode.Parse("BRL")),
            new Money(500m, CurrencyCode.Parse("BRL")),
            24,
            RatePercent: 6m,
            BenchmarkAnnualRatePercent: null,
            AnnualInflationRatePercent: 4.5m,
            FixedIncomeTaxRegime.Exempt,
            CustomTaxRatePercent: null,
            AnnualFeePercent: 0m, StartDate: new(2025, 1, 1));

        var res = FinancialCalculatorsEngine.SimulateFixedIncome(input);

        Assert.Equal(0m, res.AppliedTaxRatePercent);
        Assert.Equal(0m, res.EstimatedTax.Amount);
        Assert.Equal(res.GrossFinalBalance.Amount, res.NetFinalBalance.Amount);
        // (1.045 * 1.06) - 1 = 10.77%
        Assert.Equal(10.77m, res.EffectiveGrossAnnualRatePercent);
    }

    [Fact]
    public void InflationCorrection_CompoundsMonthlyIpcaAccurately()
    {
        var observations = new (DateOnly, decimal)[]
        {
            (new DateOnly(2025, 1, 1), 1.0m),
            (new DateOnly(2025, 2, 1), 2.0m),
        };

        var res = FinancialCalculatorsEngine.CalculateInflationCorrection(
            new Money(1000m, CurrencyCode.Parse("BRL")),
            observations,
            "BCB/SGS");

        // 1.01 * 1.02 = 1.0302 -> 1030.20, accumulated = 3.02%
        Assert.Equal(1030.20m, res.CorrectedAmount.Amount);
        Assert.Equal(3.02m, res.AccumulatedInflationPercent);
        Assert.True(res.PurchasingPowerRemainingPercent < 100m);
        Assert.Equal(2, res.Series.Count);
    }

    [Fact]
    public void RealReturn_FisherEquation_MatchesExactIdentity()
    {
        // ((1.10) / (1.05)) - 1 = 4.7619%
        var res = FinancialCalculatorsEngine.CalculateRealReturn(10m, 5m);
        Assert.Equal(4.7619m, res.RealReturnPercent);
    }

    [Fact]
    public void InternationalPurchase_CalculatesSpreadFeesAndTaxTransparently()
    {
        var res = FinancialCalculatorsEngine.CalculateInternationalPurchase(
            new Money(100m, CurrencyCode.Parse("USD")),
            CurrencyCode.Parse("BRL"),
            baseExchangeRate: 5.00m,
            spreadPercent: 4.0m,
            fixedFeeInTargetCurrency: 10.0m,
            percentageFeePercent: 0m,
            taxPercent: 3.38m);

        // base = 500, with 4% spread = 520 (spread = 20), fee = 10, tax = 520 * 0.0338 = 17.576 -> 17.58, total = 547.58
        Assert.Equal(500.00m, res.BaseConvertedAmount.Amount);
        Assert.Equal(20.00m, res.SpreadCost.Amount);
        Assert.Equal(10.00m, res.FeeCost.Amount);
        Assert.Equal(17.58m, res.TaxCost.Amount);
        Assert.Equal(547.58m, res.TotalCost.Amount);
        Assert.True(res.AllInEffectiveRate > res.EffectiveRateWithSpread);
    }

    [Fact]
    public void CompareInvestments_SelectsHighestNetBalance()
    {
        var cdb = new FixedIncomeSimulationInput(
            "CDB 100% CDI", FixedIncomeType.PostFixedCdi,
            new Money(10000m, CurrencyCode.Parse("BRL")), new Money(0m, CurrencyCode.Parse("BRL")),
            12, 100m, 12m, null, FixedIncomeTaxRegime.BrazilRegressiveIr, null, 0m, StartDate: new(2025, 1, 1));

        var lci = new FixedIncomeSimulationInput(
            "LCI 92% CDI", FixedIncomeType.PostFixedCdi,
            new Money(10000m, CurrencyCode.Parse("BRL")), new Money(0m, CurrencyCode.Parse("BRL")),
            12, 92m, 12m, null, FixedIncomeTaxRegime.Exempt, null, 0m, StartDate: new(2025, 1, 1));

        var comparison = FinancialCalculatorsEngine.CompareInvestments([cdb, lci]);

        Assert.Equal(2, comparison.Scenarios.Count);
        Assert.Equal("LCI 92% CDI", comparison.BestNetScenarioLabel);
    }

    [Property(MaxTest = 60)]
    public Property RealReturn_WhenNominalEqualsInflation_IsAlwaysZero()
    {
        return Prop.ForAll(
            Gen.Choose(-50, 500).ToArbitrary(),
            raw =>
            {
                var rate = raw / 10m;
                var res = FinancialCalculatorsEngine.CalculateRealReturn(rate, rate);
                return res.RealReturnPercent == 0m;
            });
    }

    [Fact]
    public void CompareInvestments_FewerThanTwoScenarios_ThrowsDomainException()
    {
        var onlyOne = new FixedIncomeSimulationInput(
            "Solo", FixedIncomeType.Prefixed,
            new Money(1000m, CurrencyCode.Parse("BRL")), new Money(0m, CurrencyCode.Parse("BRL")),
            12, 10m, null, null, FixedIncomeTaxRegime.Exempt, null, 0m, StartDate: new(2025, 1, 1));

        Assert.Throws<DomainException>(() => FinancialCalculatorsEngine.CompareInvestments([onlyOne]));
    }

    [Fact]
    public void FixedIncome_CustodyFeeExceedingReturn_ReducesPrincipalAndReportsNegativeNetReturn()
    {
        var input = new FixedIncomeSimulationInput(
            "Zero Yield With Fee",
            FixedIncomeType.Prefixed,
            new Money(10_000m, CurrencyCode.Parse("BRL")),
            new Money(0m, CurrencyCode.Parse("BRL")),
            Months: 12,
            RatePercent: 0m,
            BenchmarkAnnualRatePercent: null,
            AnnualInflationRatePercent: null,
            FixedIncomeTaxRegime.Exempt,
            CustomTaxRatePercent: null,
            AnnualFeePercent: 2.0m, StartDate: new(2025, 1, 1));

        var res = FinancialCalculatorsEngine.SimulateFixedIncome(input);

        Assert.Equal(10_000.00m, res.GrossFinalBalance.Amount);
        Assert.Equal(200.00m, res.EstimatedFees.Amount);
        Assert.Equal(9_800.00m, res.NetFinalBalance.Amount);
        Assert.Equal(-2.0m, res.NetReturnPercent);
    }
    [Theory]
    [InlineData(180, 22.5)]
    [InlineData(181, 20)]
    [InlineData(360, 20)]
    [InlineData(361, 17.5)]
    [InlineData(720, 17.5)]
    [InlineData(721, 15)]
    public void FixedIncome_ExactCalendarTaxBoundaries(int days, decimal rate)
    {
        var input = ReferenceInput() with { Months = 36, RedemptionDate = new DateOnly(2025, 1, 1).AddDays(days) };
        var result = FinancialCalculatorsEngine.SimulateFixedIncome(input);
        Assert.Equal(days, result.CalendarDays);
        Assert.Equal(rate, Assert.Single(result.Lots).TaxRatePercent);
    }

    [Fact]
    public void FixedIncome_DatedLotsHaveDifferentBracketsAndIndependentExpectedSettlement()
    {
        // Independent Python Decimal (precision 60), ACT/365F: 10000*1.12^(400/365),
        // plus 5000*1.12^(180/365); IR is 17.5% and 22.5% respectively.
        var input = ReferenceInput() with
        {
            Months = 14, RedemptionDate = new DateOnly(2025, 1, 1).AddDays(400),
            Contributions = [new(new DateOnly(2025, 1, 1).AddDays(220), 5000m)],
        };
        var result = FinancialCalculatorsEngine.SimulateFixedIncome(input);
        Assert.Equal(15000m, result.TotalContributed.Amount);
        Assert.Equal(16609.78m, result.GrossFinalBalance.Amount);
        Assert.Equal(296.08m, result.EstimatedTax.Amount);
        Assert.Equal(16313.70m, result.NetFinalBalance.Amount);
        Assert.Equal(new[] { 17.5m, 22.5m }, result.Lots.Select(l => l.TaxRatePercent));
        Assert.Equal(result.NetFinalBalance.Amount, result.Evolution[^1].Balance);
    }

    [Theory]
    [InlineData(15, 23.34, 5.25, 10018.09)]
    [InlineData(29, 2.71, 19.74, 10068.00)]
    public void FixedIncome_IofPrecedesIncomeTax(int days, decimal iof, decimal ir, decimal net)
    {
        var input = ReferenceInput() with { RedemptionDate = new DateOnly(2025, 1, 1).AddDays(days) };
        var result = FinancialCalculatorsEngine.SimulateFixedIncome(input);
        Assert.Equal(iof, result.EstimatedIof.Amount);
        Assert.Equal(ir, result.EstimatedTax.Amount);
        Assert.Equal(net, result.NetFinalBalance.Amount);
    }

    [Fact]
    public void FixedIncome_CustodyDoesNotReduceIncomeTaxBaseAndLossIsNotMasked()
    {
        var result = FinancialCalculatorsEngine.SimulateFixedIncome(ReferenceInput() with { AnnualFeePercent = .2m });
        // Independent daily summation of opening gross balances, annual custody / 365.
        Assert.Equal(21.17m, result.EstimatedFees.Amount);
        Assert.Equal(210m, result.EstimatedTax.Amount);
        Assert.Equal(10968.83m, result.NetFinalBalance.Amount);
        var loss = FinancialCalculatorsEngine.SimulateFixedIncome(ReferenceInput() with { RatePercent = 0m, AnnualFeePercent = 2m });
        Assert.Equal(-200m, loss.NetInterest);
        Assert.Equal(-200m, loss.Evolution[^1].AccumulatedInterest);
    }

    [Theory]
    [InlineData(2023, 1, 31, 28)]
    [InlineData(2024, 1, 31, 29)]
    [InlineData(2025, 3, 31, 30)]
    [InlineData(2025, 7, 31, 31)]
    public void FixedIncome_UsesRealMonthLengthsAndClampsSchedule(int year, int month, int day, int days)
    {
        var input = ReferenceInput() with { Months = 1, StartDate = new(year, month, day), RatePercent = 0m, MonthlyContribution = new(500m, new("BRL")) };
        var result = FinancialCalculatorsEngine.SimulateFixedIncome(input);
        Assert.Equal(days, result.CalendarDays);
        Assert.Equal(input.StartDate!.Value.AddMonths(1), result.Lots[1].ApplicationDate);
        Assert.Equal(0, result.Lots[1].HoldingDays);
        Assert.Equal(10500m, result.NetFinalBalance.Amount);
    }

    [Fact]
    public void FixedIncome_MonthlyContributionsAndTimingUseSeparateLots()
    {
        var input = ReferenceInput() with { Months = 24, MonthlyContribution = new(500m, new("BRL")) };
        var end = FinancialCalculatorsEngine.SimulateFixedIncome(input);
        var begin = FinancialCalculatorsEngine.SimulateFixedIncome(input with { ContributionTiming = ContributionTiming.BeginningOfPeriod });
        Assert.Equal(25, end.Lots.Count);
        Assert.Equal(22000m, end.TotalContributed.Amount);
        Assert.Equal(0, end.Lots[^1].HoldingDays);
        Assert.Equal(new DateOnly(2025, 1, 1), begin.Lots[1].ApplicationDate);
        Assert.True(begin.NetFinalBalance.Amount > end.NetFinalBalance.Amount);
        Assert.Contains(end.Lots, l => l.TaxRatePercent == 15m);
        Assert.Contains(end.Lots, l => l.TaxRatePercent == 22.5m);
    }

    [Fact]
    public void FixedIncome_ExemptionCustomTaxAndCdiDailyPercentageAreExplicit()
    {
        var exempt = FinancialCalculatorsEngine.SimulateFixedIncome(ReferenceInput() with { TaxRegime = FixedIncomeTaxRegime.Exempt, Instrument = FixedIncomeInstrument.Lci });
        Assert.Equal(11200m, exempt.NetFinalBalance.Amount);
        var custom = FinancialCalculatorsEngine.SimulateFixedIncome(ReferenceInput() with { TaxRegime = FixedIncomeTaxRegime.Custom, CustomTaxRatePercent = 10m, Instrument = FixedIncomeInstrument.Custom });
        Assert.Equal(11080m, custom.NetFinalBalance.Amount);
        var cdi = FinancialCalculatorsEngine.SimulateFixedIncome(ReferenceInput() with { ProductType = FixedIncomeType.PostFixedCdi, RatePercent = 92m, BenchmarkAnnualRatePercent = 12m });
        Assert.Equal(10.989372m, cdi.EffectiveGrossAnnualRatePercent);
        Assert.Throws<DomainException>(() => FinancialCalculatorsEngine.SimulateFixedIncome(ReferenceInput() with { TaxRegime = FixedIncomeTaxRegime.Exempt, Instrument = FixedIncomeInstrument.Cdb }));
    }

    [Fact]
    public void FixedIncome_RejectsInvalidDatesMixedSchedulesAndExtremeAmounts()
    {
        var input = ReferenceInput();
        Assert.Throws<DomainException>(() => FinancialCalculatorsEngine.SimulateFixedIncome(input with { RedemptionDate = input.StartDate }));
        Assert.Throws<DomainException>(() => FinancialCalculatorsEngine.SimulateFixedIncome(input with { Months = 0 }));
        Assert.Throws<DomainException>(() => FinancialCalculatorsEngine.SimulateFixedIncome(input with { RatePercent = decimal.MaxValue }));
        Assert.Throws<DomainException>(() => FinancialCalculatorsEngine.SimulateFixedIncome(input with { InitialPrincipal = new(Money.MaxMonetaryAmount, new("BRL")) }));
        var longZero = FinancialCalculatorsEngine.SimulateFixedIncome(input with { Months = 1200, RatePercent = 0m });
        Assert.Equal(10000m, longZero.NetFinalBalance.Amount);
        Assert.Equal(1201, longZero.Evolution.Count);
    }

    private static FixedIncomeSimulationInput ReferenceInput() => new(
        "CDB", FixedIncomeType.Prefixed, new(10000m, new("BRL")), new(0m, new("BRL")),
        12, 12m, null, null, FixedIncomeTaxRegime.BrazilRegressiveIr, null, 0m,
        StartDate: new(2025, 1, 1), Instrument: FixedIncomeInstrument.Cdb);

}
