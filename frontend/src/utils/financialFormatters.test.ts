import { describe, expect, it } from "vitest";
import {
  formatCommodityDisplay,
  formatCompactCurrency,
  formatCryptoPrice,
  formatIndicatorDisplay,
  formatMoney,
  formatNumber,
  formatPercent,
  localizeAssetClass,
  localizeCategory,
  localizeCommodityUnit,
  localizeFrequency,
  localizeIndicatorUnit,
  localizePriceType,
  localizeProviderConfigState,
  localizeProviderHealthStatus,
  localizeResolutionMode,
} from "./financialFormatters";

describe("financialFormatters", () => {
  it("formats BRL monetary amounts with pt-BR currency symbol instead of raw code suffix", () => {
    const pt = formatMoney("25949.29", "BRL", "pt-BR");
    expect(pt).toContain("R$");
    expect(pt).toContain("25.949,29");
    expect(pt).not.toContain("BRL");

    const en = formatMoney("25949.29", "BRL", "en-US");
    expect(en).toContain("25,949.29");
  });

  it("preserves 6 decimal places for daily Selic and CDI rates", () => {
    const selic = formatIndicatorDisplay("0.050788", "% a.d.", "BR_SELIC_DAILY", "pt-BR");
    expect(selic.formattedValue).toBe("0,050788");
    expect(selic.formattedUnit).toBe("% a.d.");

    const cdiEn = formatIndicatorDisplay("0.050788", "% a.d.", "BR_CDI_DAILY", "en-US");
    expect(cdiEn.formattedValue).toBe("0.050788");
    expect(cdiEn.formattedUnit).toBe("% / day");
  });

  it("presents normalized US BEA GDP billions clearly in trillions without 1000x distortion", () => {
    const nominalPt = formatIndicatorDisplay("33056.203", "USD bilhões", "US_BEA_GDP_NOMINAL", "pt-BR");
    expect(nominalPt.formattedValue).toBe("US$ 33,06 tri");
    expect(nominalPt.formattedUnit).toContain("33.056,2 bi USD");

    const realEn = formatIndicatorDisplay("24665.201", "USD bilhões", "US_BEA_GDP_REAL", "en-US");
    expect(realEn.formattedValue).toBe("$24.67T");
    expect(realEn.formattedUnit).toContain("$24,665.2B");
  });

  it("renders IC-Br reference indices strictly in pts and never as BRL", () => {
    const icbr = formatCommodityDisplay(
      "460.62",
      "pts (Base Dez/2005=100, cesta em BRL)",
      "INDEX",
      "pt-BR"
    );
    expect(icbr.formattedValue).toBe("460,62");
    expect(icbr.unitBadge).toBe("pts");
    expect(icbr.unitBadge).not.toBe("BRL");
  });

  it("formats EIA spot oil, Henry Hub gas, and weekly crude stocks accurately", () => {
    const brent = formatCommodityDisplay("98.28", "USD/barril", "USD", "pt-BR");
    expect(brent.formattedValue).toContain("98,28");
    expect(brent.unitBadge).toBe("/barril");

    const stocks = formatCommodityDisplay("422194", "mil barris", "VOLUME", "pt-BR");
    expect(stocks.formattedValue).toBe("422.194");
    expect(stocks.unitBadge).toBe("mil barris");
  });

  it("applies dynamic precision for high-unit and low-unit cryptocurrencies", () => {
    expect(formatCryptoPrice("59259", "USD", "pt-BR")).toContain("59.259,00");
    expect(formatCryptoPrice("1660.31", "USD", "pt-BR")).toContain("1.660,31");
    expect(formatCryptoPrice("0.18452", "USD", "pt-BR")).toContain("0,18452");
    expect(formatCryptoPrice("0.002345", "USD", "pt-BR")).toContain("0,002345");
  });

  it("formats compact currency values in pt-BR and en-US", () => {
    expect(formatCompactCurrency(25_010_000_000, "USD", "pt-BR")).toBe("US$ 25,01 bi");
    expect(formatCompactCurrency(1_190_000_000_000, "USD", "pt-BR")).toBe("US$ 1,19 tri");
    expect(formatCompactCurrency(497_550_000_000, "BRL", "pt-BR")).toBe("R$ 497,55 bi");
    expect(formatCompactCurrency(1_190_000_000_000, "USD", "en-US")).toBe("$1.19T");
  });

  it("formats signed percentages and localizes domain labels", () => {
    expect(formatPercent("-1.5", "pt-BR", 2, true)).toBe("-1,50%");
    expect(formatPercent("4.3", "en-US", 2, true)).toBe("+4.30%");
    expect(localizeFrequency("quarterly", "pt-BR")).toBe("Trimestral");
    expect(localizePriceType("MonthlyAverage", "pt-BR")).toBe("Média Mensal");
    expect(localizeCategory("Monetary Policy", "pt-BR")).toBe("Política Monetária");
    expect(localizeResolutionMode("Direct", "pt-BR")).toBe("Direta");
    expect(localizeProviderConfigState("LicenseRestricted", "pt-BR")).toBe("Restrito por licença");
    expect(localizeProviderHealthStatus("PartiallyOperational", "pt-BR")).toBe("Parcialmente operacional");
  });

  it("handles edge cases, fallbacks, en-US localization, and all domain enums", () => {
    expect(formatMoney(null, "BRL", "pt-BR")).toBe("—");
    expect(formatMoney("not-a-number", "USD", "en-US")).toBe("—");
    expect(formatMoney(100, "UNKNOWN", "pt-BR")).toContain("UNKNOWN");
    expect(formatMoney(1234, "JPY", "en-US")).toContain("1,234");

    expect(formatCompactCurrency(null, "USD", "pt-BR")).toBe("—");
    expect(formatCompactCurrency(-1_500_000, "EUR", "pt-BR")).toBe("-EUR 1,50 mi");
    expect(formatCompactCurrency(500_000, "USD", "en-US")).toBe("$500K");
    expect(formatCompactCurrency(500, "USD", "en-US")).toContain("500");
    expect(formatCompactCurrency(1_200_000, "GBP", "en-US")).toContain("M");

    expect(formatCryptoPrice(null, "USD", "pt-BR")).toBe("—");
    expect(formatCryptoPrice(0.00001234, "USD", "en-US")).toContain("0.00001234");
    expect(formatNumber(null, "pt-BR")).toBe("—");
    expect(formatNumber(1234.5, "en-US", 1, 2)).toBe("1,234.5");
    expect(formatPercent(null, "pt-BR")).toBe("—");
    expect(formatPercent(0, "pt-BR", 2, true)).toBe("0,00%");

    expect(formatIndicatorDisplay(null, "%", "X", "pt-BR").formattedValue).toBe("—");
    expect(formatIndicatorDisplay("159293", "mil empregos", "US_BLS_NONFARM_PAYROLLS", "en-US").formattedUnit).toBe("thousand jobs");
    expect(formatIndicatorDisplay("38.00", "USD/hora", "US_BLS_AVG_HOURLY_EARNINGS", "pt-BR").formattedValue).toContain("38,00");
    expect(formatIndicatorDisplay("38.00", "USD/hora", "US_BLS_AVG_HOURLY_EARNINGS", "en-US").formattedUnit).toBe("/hr");
    expect(formatIndicatorDisplay("337.476", "Índice (1982-84=100)", "US_BLS_CPI_U", "en-US").formattedValue).toBe("337.476");
    expect(formatIndicatorDisplay("4.3", "% anualizado", "US_BEA_GDP_GROWTH_Q", "en-US").formattedUnit).toBe("% annualized");
    expect(localizeIndicatorUnit("% em 4 trimestres", "en-US")).toBe("% 4Q accum.");
    expect(localizeIndicatorUnit("% trimestral", "en-US")).toBe("% QoQ");
    expect(localizeIndicatorUnit("% a.m.", "en-US")).toBe("% MoM");
    expect(localizeIndicatorUnit("% a.a.", "en-US")).toBe("% p.a.");

    expect(formatCommodityDisplay(null, "USD/barril", "USD", "pt-BR").formattedValue).toBe("—");
    expect(formatCommodityDisplay("460.62", "pts (Base Dez/2005=100, cesta em BRL)", "INDEX", "en-US").unitBadge).toBe("pts");
    expect(formatCommodityDisplay("422194", "mil barris", "VOLUME", "en-US").unitBadge).toBe("thousand bbl");
    expect(formatCommodityDisplay("91.8", "USD/barril", "USD", "en-US").unitBadge).toBe("/bbl");
    expect(formatCommodityDisplay("13109", "USD/tonelada métrica", "USD", "en-US").unitBadge).toBe("/mt");
    expect(formatCommodityDisplay("3821", "USD/onça troy", "USD", "en-US").unitBadge).toBe("/troy oz");
    expect(formatCommodityDisplay("7.05", "USD/kg", "USD", "pt-BR").unitBadge).toBe("/kg");
    expect(formatCommodityDisplay("90.6", "USD/dmtu", "USD", "pt-BR").unitBadge).toBe("/dmtu");
    for (const language of ["pt-BR", "en-US"]) {
      const iron = formatCommodityDisplay("90.6", "USD/dmt", "USD", language);
      expect(iron.unitBadge).toBe("/dmt");
      expect(iron.unitNote).toBe("USD/dmt");
      expect(iron.formattedValue).toContain(language === "pt-BR" ? "90,60" : "90.60");
    }
    expect(formatCommodityDisplay("3.3", "USD/MMBtu", "USD", "pt-BR").unitBadge).toBe("/MMBtu");
    expect(localizeCommodityUnit("USD/tonelada métrica", "en-US")).toContain("metric ton");

    for (const f of ["realtime", "intraday", "daily", "weekly", "monthly", "quarterly", "annual", "historical", "custom"]) {
      expect(localizeFrequency(f, "pt-BR")).toBeTruthy();
      expect(localizeFrequency(f, "en-US")).toBeTruthy();
    }
    for (const pt of ["Spot", "ReferenceIndex", "MonthlyAverage", "Inventory", "Futures", "Other"]) {
      expect(localizePriceType(pt, "pt-BR")).toBeTruthy();
      expect(localizePriceType(pt, "en-US")).toBeTruthy();
    }
    for (const cat of ["Energy", "Agriculture", "Metals", "Precious Metals", "Composite", "Inflation", "Labor", "GDP", "Trade", "Macro", "Monetary Policy", "Custom"]) {
      expect(localizeCategory(cat, "pt-BR")).toBeTruthy();
      expect(localizeCategory(cat, "en-US")).toBeTruthy();
    }
    for (const m of ["Direct", "Inverse", "Cross", "Identity", "Other"]) {
      expect(localizeResolutionMode(m, "pt-BR")).toBeTruthy();
      expect(localizeResolutionMode(m, "en-US")).toBeTruthy();
    }
    for (const ac of ["FiatCurrency", "Equity", "MarketIndex", "Cryptocurrency", "Commodity", "EconomicIndicator", "Other"]) {
      expect(localizeAssetClass(ac, "pt-BR")).toBeTruthy();
      expect(localizeAssetClass(ac, "en-US")).toBeTruthy();
    }
    for (const cs of ["Enabled", "Active", "CredentialRequired", "LicenseRestricted", "Disabled", "Unavailable", undefined]) {
      expect(localizeProviderConfigState(cs, "pt-BR")).toBeTruthy();
      expect(localizeProviderConfigState(cs, "en-US")).toBeTruthy();
    }
    for (const hs of ["Operational", "PartiallyOperational", "TemporarilyUnavailable", "StaleData", "RateLimitReached", "NotYetValidated", undefined]) {
      expect(localizeProviderHealthStatus(hs, "pt-BR")).toBeTruthy();
      expect(localizeProviderHealthStatus(hs, "en-US")).toBeTruthy();
    }
  });
});
