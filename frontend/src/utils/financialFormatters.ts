import { getCurrencyMinorUnits } from "@/data/currencies";

export type AppLocale = "pt-BR" | "en-US";

function toLocale(language: string): AppLocale {
  return language === "en-US" ? "en-US" : "pt-BR";
}

function toNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function formatMoney(
  raw: string | number | null | undefined,
  currencyCode: string,
  language: string = "pt-BR",
  options?: { minimumFractionDigits?: number; maximumFractionDigits?: number }
): string {
  const value = toNumber(raw);
  if (value === null) return "—";
  const locale = toLocale(language);
  const minor = getCurrencyMinorUnits(currencyCode);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: options?.minimumFractionDigits ?? minor,
      maximumFractionDigits: options?.maximumFractionDigits ?? minor,
    }).format(value);
  } catch {
    return `${formatNumber(value, locale, minor)} ${currencyCode}`;
  }
}

export function formatCompactCurrency(
  raw: string | number | null | undefined,
  currencyCode: string,
  language: string = "pt-BR"
): string {
  const value = toNumber(raw);
  if (value === null) return "—";
  const locale = toLocale(language);
  const abs = Math.abs(value);

  if (locale === "pt-BR") {
    const sign = value < 0 ? "-" : "";
    const prefix = currencyCode === "BRL" ? "R$ " : currencyCode === "USD" ? "US$ " : `${currencyCode} `;
    if (abs >= 1e12) {
      return `${sign}${prefix}${formatNumber(abs / 1e12, locale, 2)} tri`;
    }
    if (abs >= 1e9) {
      return `${sign}${prefix}${formatNumber(abs / 1e9, locale, 2)} bi`;
    }
    if (abs >= 1e6) {
      return `${sign}${prefix}${formatNumber(abs / 1e6, locale, 2)} mi`;
    }
    return formatMoney(value, currencyCode, locale);
  }

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      notation: "compact",
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return formatMoney(value, currencyCode, locale);
  }
}

export function formatCryptoPrice(
  raw: string | number | null | undefined,
  currencyCode: string = "USD",
  language: string = "pt-BR"
): string {
  const value = toNumber(raw);
  if (value === null) return "—";
  const abs = Math.abs(value);
  let minDigits = 2;
  let maxDigits = 2;
  if (abs > 0 && abs < 0.01) {
    minDigits = 6;
    maxDigits = 8;
  } else if (abs < 1) {
    minDigits = 4;
    maxDigits = 6;
  } else if (abs < 10) {
    minDigits = 2;
    maxDigits = 4;
  }
  return formatMoney(value, currencyCode, language, {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  });
}

export function formatNumber(
  raw: string | number | null | undefined,
  language: string = "pt-BR",
  decimals = 2,
  maxDecimals?: number
): string {
  const value = toNumber(raw);
  if (value === null) return "—";
  return new Intl.NumberFormat(toLocale(language), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: maxDecimals ?? decimals,
  }).format(value);
}

export function getAdaptiveRatePrecision(
  raw: string | number | null | undefined
): { min: number; max: number } {
  const value = toNumber(raw);
  if (value === null || value === 0) return { min: 4, max: 4 };
  const abs = Math.abs(value);
  if (abs >= 100) return { min: 2, max: 4 };
  if (abs >= 1) return { min: 4, max: 4 };
  if (abs >= 0.01) return { min: 4, max: 6 };
  if (abs >= 0.0001) return { min: 6, max: 8 };
  return { min: 8, max: 8 };
}

export function formatExchangeRate(
  raw: string | number | null | undefined,
  language: string = "pt-BR"
): string {
  const value = toNumber(raw);
  if (value === null) return "—";
  const { min, max } = getAdaptiveRatePrecision(value);
  return formatNumber(value, language, min, max);
}

export function formatUtcDate(
  raw: string | null | undefined,
  language: string = "pt-BR",
  dateStyle: "short" | "medium" = "medium"
): string {
  if (!raw) return "—";
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat(toLocale(language), { dateStyle, timeZone: "UTC" }).format(parsed);
}

export function formatPercent(
  raw: string | number | null | undefined,
  language: string = "pt-BR",
  decimals = 2,
  showSign = false
): string {
  const value = toNumber(raw);
  if (value === null) return "—";
  const locale = toLocale(language);
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    signDisplay: showSign ? "exceptZero" : "auto",
  }).format(value);
  return `${formatted}%`;
}

export function formatIndicatorDisplay(
  raw: string | number | null | undefined,
  unit: string,
  indicatorCode: string,
  language: string = "pt-BR"
): { formattedValue: string; formattedUnit: string } {
  const value = toNumber(raw);
  const locale = toLocale(language);
  const isPt = locale === "pt-BR";
  if (value === null) {
    return { formattedValue: "—", formattedUnit: unit };
  }

  const lowerUnit = unit.toLowerCase();
  const upperCode = indicatorCode.toUpperCase();

  // Preserve full precision on daily Brazil Selic / CDI rates (never truncate 0.050788% to 0.05%)
  if (upperCode === "BR_SELIC_DAILY" || upperCode === "BR_CDI_DAILY" || lowerUnit.includes("% a.d.")) {
    return {
      formattedValue: formatNumber(value, locale, 6, 6),
      formattedUnit: isPt ? "% a.d." : "% / day",
    };
  }

  // US BEA GDP in USD billions: present clearly in trillions when >= 1,000 billion
  if (lowerUnit.includes("usd bilhões") || lowerUnit.includes("usd billions")) {
    if (Math.abs(value) >= 1000) {
      const trillions = value / 1000;
      return {
        formattedValue: isPt
          ? `US$ ${formatNumber(trillions, locale, 2)} tri`
          : `$${formatNumber(trillions, locale, 2)}T`,
        formattedUnit: isPt
          ? `(${formatNumber(value, locale, 1)} bi USD)`
          : `($${formatNumber(value, locale, 1)}B)`,
      };
    }
    return {
      formattedValue: isPt
        ? `US$ ${formatNumber(value, locale, 2)} bi`
        : `$${formatNumber(value, locale, 2)}B`,
      formattedUnit: "",
    };
  }

  if (lowerUnit.includes("usd/hora") || lowerUnit.includes("usd/hour")) {
    return {
      formattedValue: formatMoney(value, "USD", locale),
      formattedUnit: isPt ? "/hora" : "/hr",
    };
  }

  if (lowerUnit.includes("mil empregos") || lowerUnit.includes("thousand jobs")) {
    return {
      formattedValue: formatNumber(value, locale, 0, 0),
      formattedUnit: isPt ? "mil empregos" : "thousand jobs",
    };
  }

  if (lowerUnit.startsWith("índice") || lowerUnit.startsWith("index")) {
    return {
      formattedValue: formatNumber(value, locale, 2, 3),
      formattedUnit: localizeIndicatorUnit(unit, locale),
    };
  }

  if (lowerUnit.startsWith("%")) {
    return {
      formattedValue: formatNumber(value, locale, 2, 2),
      formattedUnit: localizeIndicatorUnit(unit, locale),
    };
  }

  return {
    formattedValue: formatNumber(value, locale, 2, 4),
    formattedUnit: localizeIndicatorUnit(unit, locale),
  };
}

export function localizeIndicatorUnit(unit: string, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  if (isPt) return unit;
  return unit
    .replace("% a.a.", "% p.a.")
    .replace("% a.m.", "% MoM")
    .replace("% a.d.", "% / day")
    .replace("% anualizado", "% annualized")
    .replace("% trimestral", "% QoQ")
    .replace("% em 4 trimestres", "% 4Q accum.")
    .replace("USD bilhões", "USD billions")
    .replace("mil empregos", "thousand jobs")
    .replace("USD/hora", "USD/hr")
    .replace("Índice", "Index");
}

export function formatCommodityDisplay(
  raw: string | number | null | undefined,
  unit: string,
  currency: string,
  language: string = "pt-BR"
): { formattedValue: string; unitBadge: string; unitNote: string } {
  const value = toNumber(raw);
  const locale = toLocale(language);
  const isPt = locale === "pt-BR";
  if (value === null) {
    return { formattedValue: "—", unitBadge: "", unitNote: unit };
  }

  const upperCurrency = (currency || "").toUpperCase();
  const lowerUnit = (unit || "").toLowerCase();

  // Reference Index (IC-Br): ALWAYS points, NEVER BRL currency
  if (upperCurrency === "INDEX" || lowerUnit.includes("pts") || lowerUnit.includes("base dez/2005")) {
    return {
      formattedValue: formatNumber(value, locale, 2, 2),
      unitBadge: "pts",
      unitNote: isPt ? "Base Dez/2005=100 (cesta em BRL)" : "Index pts (Base Dec/2005=100, BRL basket)",
    };
  }

  // Physical Inventory Volume (EIA Crude Stocks)
  if (upperCurrency === "VOLUME" || lowerUnit.includes("mil barris")) {
    return {
      formattedValue: formatNumber(value, locale, 0, 0),
      unitBadge: isPt ? "mil barris" : "thousand bbl",
      unitNote: isPt ? "Estoques físicos (ex-SPR)" : "Physical stocks (ex-SPR)",
    };
  }

  // dmt (dry metric ton) and dmtu (one percent iron unit) remain distinct.
  const suffix = lowerUnit.includes("barril") || lowerUnit.includes("bbl")
    ? isPt ? "/barril" : "/bbl"
    : lowerUnit.includes("mmbtu")
      ? "/MMBtu"
      : lowerUnit.includes("onça") || lowerUnit.includes("troy")
        ? isPt ? "/oz troy" : "/troy oz"
        : lowerUnit.includes("tonelada") || lowerUnit.includes("/mt")
          ? isPt ? "/t métrica" : "/mt"
          : lowerUnit.includes("dmtu")
            ? "/dmtu"
            : lowerUnit.includes("/dmt")
              ? "/dmt"
              : lowerUnit.includes("/kg")
              ? "/kg"
              : "";

  return {
    formattedValue: formatMoney(value, upperCurrency || "USD", locale),
    unitBadge: suffix,
    unitNote: localizeCommodityUnit(unit, locale),
  };
}

export function localizeCommodityUnit(unit: string, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  if (isPt) return unit;
  return unit
    .replace("USD/barril", "USD/barrel")
    .replace("USD/onça troy", "USD/troy oz")
    .replace("USD/tonelada métrica", "USD/metric ton")
    .replace("mil barris", "thousand barrels")
    .replace("pts (Base Dez/2005=100, cesta em BRL)", "pts (Base Dec/2005=100, BRL basket)");
}

export function localizeFrequency(freq: string, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  const key = (freq || "").toLowerCase();
  const pt: Record<string, string> = {
    realtime: "Tempo real",
    intraday: "Intradiário",
    daily: "Diário",
    weekly: "Semanal",
    monthly: "Mensal",
    quarterly: "Trimestral",
    historical: "Anual / Histórico",
  };
  const en: Record<string, string> = {
    realtime: "Real-time",
    intraday: "Intraday",
    daily: "Daily",
    weekly: "Weekly",
    monthly: "Monthly",
    quarterly: "Quarterly",
    historical: "Annual / Historical",
  };
  return (isPt ? pt : en)[key] ?? freq;
}

export function localizePriceType(priceType: string, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  const key = (priceType || "").toLowerCase();
  const pt: Record<string, string> = {
    spot: "Preço Spot",
    monthlyaverage: "Média Mensal",
    referenceindex: "Índice de Referência",
    inventory: "Estoque Físico",
  };
  const en: Record<string, string> = {
    spot: "Spot Price",
    monthlyaverage: "Monthly Average",
    referenceindex: "Reference Index",
    inventory: "Physical Inventory",
  };
  return (isPt ? pt : en)[key] ?? priceType;
}

export function localizeCategory(category: string, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  const pt: Record<string, string> = {
    Energy: "Energia",
    Metals: "Metais",
    Agriculture: "Agropecuária",
    Composite: "Índice Composto",
    "Monetary Policy": "Política Monetária",
    Inflation: "Inflação",
    GDP: "PIB",
    Labor: "Emprego & Trabalho",
    Industry: "Indústria",
    "Retail & Services": "Varejo & Serviços",
    Trade: "Comércio Exterior",
    Macroeconomic: "Macroeconomia",
  };
  if (isPt) return pt[category] ?? category;
  return category;
}

export function localizeResolutionMode(mode: string, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  const key = (mode || "").toLowerCase();
  const pt: Record<string, string> = {
    direct: "Direta",
    inverse: "Inversa",
    cross: "Cruzada",
    identity: "Identidade",
  };
  const en: Record<string, string> = {
    direct: "Direct",
    inverse: "Inverse",
    cross: "Cross",
    identity: "Identity",
  };
  return (isPt ? pt : en)[key] ?? mode;
}

export function localizeAssetClass(assetClass: string, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  const pt: Record<string, string> = {
    FiatCurrency: "Moeda / Câmbio",
    EconomicIndicator: "Indicador Econômico",
    Commodity: "Commodity",
    Cryptocurrency: "Criptomoeda",
    Equity: "Ação / Empresa",
    MarketIndex: "Índice",
  };
  const en: Record<string, string> = {
    FiatCurrency: "Currency / FX",
    EconomicIndicator: "Economic Indicator",
    Commodity: "Commodity",
    Cryptocurrency: "Cryptocurrency",
    Equity: "Equity / Company",
    MarketIndex: "Market Index",
  };
  return (isPt ? pt : en)[assetClass] ?? assetClass;
}

export function localizeProviderConfigState(state: string | undefined, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  const pt: Record<string, string> = {
    Enabled: "Habilitado",
    Disabled: "Desabilitado",
    CredentialRequired: "Credencial pendente",
    LicenseRestricted: "Restrito por licença",
  };
  const en: Record<string, string> = {
    Enabled: "Enabled",
    Disabled: "Disabled",
    CredentialRequired: "Credential pending",
    LicenseRestricted: "License restricted",
  };
  return (isPt ? pt : en)[state ?? "Enabled"] ?? state ?? "";
}

export function localizeProviderHealthStatus(status: string | undefined, language: string): string {
  const isPt = toLocale(language) === "pt-BR";
  const pt: Record<string, string> = {
    Operational: "Operacional",
    PartiallyOperational: "Parcialmente operacional",
    TemporarilyUnavailable: "Temporariamente indisponível",
    StaleData: "Dados desatualizados",
    RateLimitReached: "Limite de consumo atingido",
    NotYetValidated: "Ainda não validado",
  };
  const en: Record<string, string> = {
    Operational: "Operational",
    PartiallyOperational: "Partially operational",
    TemporarilyUnavailable: "Temporarily unavailable",
    StaleData: "Stale data",
    RateLimitReached: "Rate limit reached",
    NotYetValidated: "Not yet validated",
  };
  return (isPt ? pt : en)[status ?? "NotYetValidated"] ?? status ?? "";
}
