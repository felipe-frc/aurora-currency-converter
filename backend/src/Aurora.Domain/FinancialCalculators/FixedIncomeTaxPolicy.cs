using Aurora.Domain.Common;

namespace Aurora.Domain.FinancialCalculators;

public enum FixedIncomeInstrument { Custom, Cdb, Lci, Lca, Treasury }

/// <summary>Resident individual, single redemption, no coupons or fund come-cotas.
/// Lei 11.033/2004 art. 1; Decreto 6.306/2007 art. 32 and annex.
/// Rules verified 2026-12-03; future simulations assume unchanged legislation.</summary>
public static class FixedIncomeTaxPolicy
{
    private static readonly int[] IofPercentByDay =
        [100, 96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3];

    public static decimal IncomeTaxPercent(FixedIncomeTaxRegime regime, int days, decimal? custom) => regime switch
    {
        FixedIncomeTaxRegime.Exempt => 0m,
        FixedIncomeTaxRegime.BrazilRegressiveIr => days switch
        {
            <= 180 => 22.5m,
            <= 360 => 20m,
            <= 720 => 17.5m,
            _ => 15m,
        },
        FixedIncomeTaxRegime.Custom when custom is >= 0m and <= 100m => custom.Value,
        _ => throw new DomainException("invalid_tax", "Supply a supported tax regime and custom tax between 0 and 100%."),
    };

    public static decimal IofPercent(int days) => days >= 30 ? 0m :
        days >= 0 ? IofPercentByDay[days] : throw new DomainException("invalid_period", "Holding days cannot be negative.");

    public static void Validate(FixedIncomeSimulationInput input)
    {
        if (input.Instrument != FixedIncomeInstrument.Custom && input.InitialPrincipal.Currency.Value != "BRL")
            throw new DomainException("currency_mismatch", "Brazilian instrument simulations require BRL settlement amounts.");
        if (!Enum.IsDefined(input.Instrument) || !Enum.IsDefined(input.TaxRegime))
            throw new DomainException("invalid_product_type", "Unsupported financial instrument or tax regime.");
        if (input.Instrument is FixedIncomeInstrument.Lci or FixedIncomeInstrument.Lca && input.TaxRegime != FixedIncomeTaxRegime.Exempt)
            throw new DomainException("invalid_tax_regime", "LCI/LCA for resident individuals requires the exempt regime.");
        if (input.Instrument is FixedIncomeInstrument.Cdb or FixedIncomeInstrument.Treasury && input.TaxRegime != FixedIncomeTaxRegime.BrazilRegressiveIr)
            throw new DomainException("invalid_tax_regime", "CDB/Treasury requires regressive income tax for resident individuals.");
        if (input.Instrument is FixedIncomeInstrument.Cdb or FixedIncomeInstrument.Treasury && !input.ApplyIof)
            throw new DomainException("invalid_tax_regime", "CDB/Treasury redemptions require the IOF schedule.");
        _ = IncomeTaxPercent(input.TaxRegime, 0, input.CustomTaxRatePercent);
    }
}
