using Aurora.Domain.Assets;
using Aurora.Domain.Common;
using Aurora.Domain.FinancialCalculators;
using Aurora.Domain.FinancialEngine;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;
using FsCheck;
using FsCheck.Xunit;
using Xunit;

namespace Aurora.UnitTests;

public sealed class FinancialEngineTests
{
    private static readonly DateTimeOffset FixedRefTime = new(2026, 12, 1, 15, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset FixedIngestTime = new(2026, 12, 1, 15, 5, 0, TimeSpan.Zero);

    [Fact]
    public void ConvertDirect_UsesExactDecimalPrecisionWithoutFloatDrift()
    {
        var source = Money.ForConversionInput(0.10m, new CurrencyCode("USD"));
        var rate = new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), 0.2m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");

        var result = FinancialConversionEngine.ConvertDirect(source, rate);

        Assert.Equal(0.02m, result.Target.Amount);
        Assert.Equal("BRL", result.Target.Currency.Value);
        Assert.Equal(2, result.MinorUnits);
        Assert.Equal("Direct", result.ResolutionMode);
    }

    [Fact]
    public void ConvertDirect_RespectsIso4217ZeroMinorUnitsForJpy()
    {
        var source = Money.ForConversionInput(10.50m, new CurrencyCode("USD"));
        var rate = new ExchangeRate(new CurrencyPair(new("USD"), new("JPY")), 159.79m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");

        var result = FinancialConversionEngine.ConvertDirect(source, rate);

        // 10.50 * 159.79 = 1677.795 -> 1678 JPY (0 decimal places)
        Assert.Equal(1678m, result.Target.Amount);
        Assert.Equal(0, result.MinorUnits);
    }

    [Fact]
    public void ConvertDirect_UsesBankersRoundingToEven()
    {
        var source = Money.ForConversionInput(1m, new CurrencyCode("USD"));
        var rateEven = new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), 1.005m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");
        var rateOdd = new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), 1.015m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");

        Assert.Equal(1.00m, FinancialConversionEngine.ConvertDirect(source, rateEven).Target.Amount);
        Assert.Equal(1.02m, FinancialConversionEngine.ConvertDirect(source, rateOdd).Target.Amount);
    }

    [Fact]
    public void ConvertInverse_PreservesIntermediatePrecisionBeforeFinalRounding()
    {
        var usdToBrl = new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), 5.5626m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");
        var source = Money.ForConversionInput(556.26m, new CurrencyCode("BRL"));

        var result = FinancialConversionEngine.ConvertInverse(source, usdToBrl);

        Assert.Equal(100.00m, result.Target.Amount);
        Assert.Equal("USD", result.Target.Currency.Value);
        Assert.Equal("Inverse", result.ResolutionMode);
    }

    [Fact]
    public void ConvertCrossViaPivot_ComputesExactTriangulationAndRejectsMismatchedProviders()
    {
        var eurToBrl = new ExchangeRate(new CurrencyPair(new("EUR"), new("BRL")), 6.00m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");
        var eurToUsd = new ExchangeRate(new CurrencyPair(new("EUR"), new("USD")), 1.20m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");

        var result = FinancialConversionEngine.ConvertCrossViaPivot(
            Money.ForConversionInput(600m, new CurrencyCode("BRL")),
            eurToBrl,
            eurToUsd);

        Assert.Equal(120.00m, result.Target.Amount);
        Assert.Equal(0.2m, result.EffectiveRate);
        Assert.Equal("CrossViaEUR", result.ResolutionMode);

        var otherProviderLeg = new ExchangeRate(new CurrencyPair(new("EUR"), new("USD")), 1.20m, FixedRefTime, FixedIngestTime, "BCB/PTAX");
        var ex = Assert.Throws<DomainException>(() =>
            FinancialConversionEngine.ConvertCrossViaPivot(Money.ForConversionInput(100m, new("BRL")), eurToBrl, otherProviderLeg));
        Assert.Equal("incompatible_methodology", ex.Code);
    }

    [Fact]
    public void DomainValidation_RejectsInvalidAmountsOverflowAndInvalidRates()
    {
        Assert.Throws<DomainException>(() => Money.ForConversionInput(0m, new("USD")));
        Assert.Throws<DomainException>(() => Money.ForConversionInput(-10m, new("USD")));
        Assert.Throws<DomainException>(() => Money.ForConversionInput(Money.MaxMonetaryAmount + 1m, new("USD")));
        Assert.Throws<DomainException>(() => new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), 0m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter"));
        Assert.Throws<DomainException>(() => new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), ExchangeRate.MaxExchangeRate + 1m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter"));

        // Multiplication overflow beyond MaxMonetaryAmount
        var hugeSource = Money.ForConversionInput(1_000_000_000m, new("USD"));
        var hugeRate = new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), 10_000m, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");
        var ex = Assert.Throws<DomainException>(() => FinancialConversionEngine.ConvertDirect(hugeSource, hugeRate));
        Assert.Equal("amount_overflow", ex.Code);
    }

    [Fact]
    public void ConvertBatch_EnforcesNonEmptyAndMaxBatchSize()
    {
        Assert.Throws<DomainException>(() => FinancialConversionEngine.ConvertBatch([], _ => throw new InvalidOperationException()));

        var oversized = Enumerable.Range(0, FinancialConversionEngine.MaxBatchSize + 1)
            .Select(_ => (Money.ForConversionInput(10m, new("USD")), new CurrencyCode("BRL")))
            .ToArray();

        var ex = Assert.Throws<DomainException>(() => FinancialConversionEngine.ConvertBatch(oversized, _ => throw new InvalidOperationException()));
        Assert.Equal("batch_limit_exceeded", ex.Code);
    }

    [Fact]
    public void UnifiedAssetIdentifierAndMarketQuote_PreventCollisionsAndInvalidComparisons()
    {
        var b3Stock = new AssetIdentifier(AssetClass.Equity, "B3", "PETR4");
        var usStock = new AssetIdentifier(AssetClass.Equity, "NASDAQ", "AAPL");
        var crypto = new AssetIdentifier(AssetClass.Cryptocurrency, "GLOBAL", "BTC");

        Assert.Equal("EQ:B3:PETR4", b3Stock.Canonical);
        Assert.NotEqual(b3Stock, usStock);
        Assert.NotEqual(b3Stock, crypto);

        var q1 = new MarketQuote(b3Stock, new CurrencyCode("BRL"), 35.00m, FixedRefTime.AddDays(-1), FixedIngestTime, "ProviderA", DataGranularity.Daily, ValidityState.Valid);
        var q2 = new MarketQuote(b3Stock, new CurrencyCode("BRL"), 38.50m, FixedRefTime, FixedIngestTime, "ProviderA", DataGranularity.Daily, ValidityState.Valid);
        var qDifferentCurrency = new MarketQuote(b3Stock, new CurrencyCode("USD"), 7.00m, FixedRefTime, FixedIngestTime, "ProviderA", DataGranularity.Daily, ValidityState.Valid);

        Assert.True(q2.TryCalculatePercentageChange(q1, out var pct));
        Assert.Equal(10m, pct);
        Assert.False(qDifferentCurrency.TryCalculatePercentageChange(q1, out _));
    }

    [Fact]
    public void CompoundInterestCalculator_ProducesDeterministicDecimalOutput()
    {
        var sim = CompoundInterestCalculator.Simulate(
            new Money(1000m, new("BRL")),
            new Money(100m, new("BRL")),
            0m,
            12);

        Assert.Equal(2200.00m, sim.FinalBalance.Amount);
        Assert.Equal(2200.00m, sim.TotalContributed.Amount);
        Assert.Equal(0.00m, sim.TotalInterest.Amount);
    }

    [Property(MaxTest = 100)]
    public bool Property_IdentityConversionPreservesRoundedAmount(PositiveInt rawCents)
    {
        var amount = Math.Min(1_000_000m, rawCents.Get / 100m);
        if (amount < Money.MinConvertibleAmount)
        {
            return true;
        }

        var source = Money.ForConversionInput(amount, new CurrencyCode("BRL"));
        var res = FinancialConversionEngine.ConvertIdentity(source, FixedRefTime);
        return res.EffectiveRate == 1m && res.Target.Amount == decimal.Round(amount, 2, MidpointRounding.ToEven);
    }

    [Property(MaxTest = 100)]
    public bool Property_DirectConversionIsMonotonicAndNonNegative(PositiveInt a, PositiveInt b, PositiveInt rateBasis)
    {
        var low = Math.Min(a.Get, b.Get) / 100m;
        var high = Math.Max(a.Get, b.Get) / 100m;
        var rateValue = Math.Max(0.01m, (rateBasis.Get % 50000) / 1000m);

        if (low < Money.MinConvertibleAmount || high > 1_000_000m)
        {
            return true;
        }

        var rate = new ExchangeRate(new CurrencyPair(new("USD"), new("BRL")), rateValue, FixedRefTime, FixedIngestTime, "ECB/Frankfurter");
        var rLow = FinancialConversionEngine.ConvertDirect(Money.ForConversionInput(low, new("USD")), rate);
        var rHigh = FinancialConversionEngine.ConvertDirect(Money.ForConversionInput(high, new("USD")), rate);

        return rLow.Target.Amount >= 0m && rLow.Target.Amount <= rHigh.Target.Amount;
    }
}
