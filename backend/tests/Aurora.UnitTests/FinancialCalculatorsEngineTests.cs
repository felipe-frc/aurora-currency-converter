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
    [InlineData(6, 22.5)]
    [InlineData(12, 20.0)]
    [InlineData(24, 17.5)]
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
            AnnualFeePercent: 0m);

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
            AnnualFeePercent: 0m);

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
            12, 100m, 12m, null, FixedIncomeTaxRegime.BrazilRegressiveIr, null, 0m);

        var lci = new FixedIncomeSimulationInput(
            "LCI 92% CDI", FixedIncomeType.PostFixedCdi,
            new Money(10000m, CurrencyCode.Parse("BRL")), new Money(0m, CurrencyCode.Parse("BRL")),
            12, 92m, 12m, null, FixedIncomeTaxRegime.Exempt, null, 0m);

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
            12, 10m, null, null, FixedIncomeTaxRegime.Exempt, null, 0m);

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
            AnnualFeePercent: 2.0m);

        var res = FinancialCalculatorsEngine.SimulateFixedIncome(input);

        Assert.Equal(10_000.00m, res.GrossFinalBalance.Amount);
        Assert.Equal(200.00m, res.EstimatedFees.Amount);
        Assert.Equal(9_800.00m, res.NetFinalBalance.Amount);
        Assert.Equal(-2.0m, res.NetReturnPercent);
    }
}
