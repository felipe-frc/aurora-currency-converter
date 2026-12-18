import { afterEach, describe, expect, it, vi } from "vitest";

describe("platformApi HTTP client", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("throws backend_not_configured when VITE_PLATFORM_API_URL is empty", async () => {
    vi.stubEnv("VITE_PLATFORM_API_URL", "");
    const mod = await import("@/services/platformApi");
    expect(mod.isPlatformBackendConfigured()).toBe(false);
    await expect(mod.platformApi.getProviders()).rejects.toMatchObject({
      code: "backend_not_configured",
    });
  });

  it("rejects insecure non-localhost HTTP URLs", async () => {
    vi.stubEnv("VITE_PLATFORM_API_URL", "http://example.com");
    const mod = await import("@/services/platformApi");
    await expect(mod.platformApi.getProviders()).rejects.toMatchObject({
      code: "insecure_url",
    });
  });

  it("calls all endpoints with valid localhost URL and parses JSON responses", async () => {
    vi.stubEnv("VITE_PLATFORM_API_URL", "http://localhost:8080");
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const ok = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });

      if (url.includes("/providers")) return ok({ items: [] });
      if (url.includes("/rates/latest")) return ok({ base: "USD", rates: { BRL: "5.5" } });
      if (url.includes("/rates/history")) return ok({ base: "USD", quote: "BRL", points: [] });
      if (url.includes("/convert/batch")) return ok({ items: [] });
      if (url.includes("/economics/indicators")) return ok({ items: [] });
      if (url.includes("/economics/history")) return ok({ indicatorCode: "BR_SELIC_TARGET", points: [] });
      if (url.includes("/commodities/history")) return ok({ code: "ICBR_TOTAL", points: [] });
      if (url.includes("/commodities")) return ok({ items: [] });
      if (url.includes("/calendar/events")) return ok({ items: [] });
      if (url.includes("/markets/")) return ok({ category: "crypto", isAvailable: false, items: [] });
      if (url.includes("/assets/search")) return ok({ items: [] });
      if (url.includes("/fundamentals/br")) return ok({ items: [] });
      if (url.includes("/fundamentals/us/")) return ok({ symbol: "AAPL", metrics: [] });
      return ok({ ok: true });
    });
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("@/services/platformApi");
    expect(mod.isPlatformBackendConfigured()).toBe(true);
    expect(mod.getPlatformApiBaseUrl()).toBe("http://localhost:8080");

    await mod.platformApi.getProviders();
    await mod.platformApi.getLatestRates("USD", ["BRL"]);
    await mod.platformApi.getHistoricalRates("USD", "BRL", "2026-01-01", "2026-02-01");
    await mod.platformApi.convertBatch([{ from: "USD", to: "BRL", amount: "100" }]);
    await mod.platformApi.getEconomicIndicators();
    await mod.platformApi.getEconomicHistory("BR_SELIC_TARGET", "2026-01-01", "2026-02-01");
    await mod.platformApi.getCommodities();
    await mod.platformApi.getCommodityHistory("ICBR_TOTAL", "2026-01-01", "2026-02-01");
    await mod.platformApi.getCalendarEvents("2026-01-01", "2026-02-01", "BR", "Inflation");
    await mod.platformApi.getMarketCategory("crypto");
    await mod.platformApi.searchAssets("USD", "FX", 10);
    await mod.platformApi.getUsFundamentals("AAPL");
    await mod.platformApi.searchBrCompanies("PETROBRAS", 10);
    await mod.platformApi.calculateCompoundInterest({
      initialPrincipal: "1000",
      monthlyContribution: "100",
      currency: "BRL",
      ratePercent: "12",
      ratePeriodicity: "Annual",
      months: 12,
    });
    await mod.platformApi.simulateFixedIncome({
      label: "CDB",
      productType: "Prefixed",
      currency: "BRL",
      initialPrincipal: "1000",
      monthlyContribution: "0",
      months: 12,
      ratePercent: "12",
      taxRegime: "Exempt",
      annualFeePercent: "0",
    });
    await mod.platformApi.compareInvestments([]);
    await mod.platformApi.calculateInflation({
      amount: "1000",
      currency: "BRL",
      startDate: "2024-01-01",
      endDate: "2025-01-01",
    });
    await mod.platformApi.calculateRealReturn({
      nominalReturnPercent: "10",
      inflationPercent: "5",
    });
    await mod.platformApi.calculateInternationalPurchase({
      foreignAmount: "100",
      foreignCurrency: "USD",
      targetCurrency: "BRL",
      spreadPercent: "4",
      fixedFee: "0",
      percentageFeePercent: "0",
      taxPercent: "3.38",
    });

    expect(fetchMock).toHaveBeenCalledTimes(19);
  });

  it("maps RFC 9457 ProblemDetails errors and network errors cleanly", async () => {
    vi.stubEnv("VITE_PLATFORM_API_URL", "http://localhost:8080");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ errorCode: "invalid_period", detail: "Bad period" }), {
          status: 422,
          headers: { "Content-Type": "application/problem+json" },
        })
      ).mockRejectedValueOnce(new TypeError("Failed to fetch"))
    );

    const mod = await import("@/services/platformApi");
    await expect(mod.platformApi.getProviders()).rejects.toMatchObject({
      code: "invalid_period",
      message: "Bad period",
      status: 422,
    });
    await expect(mod.platformApi.getProviders()).rejects.toMatchObject({
      code: "network_error",
    });
  });

  it("paginates all pages for getAllEconomicHistory, getAllHistoricalRates and getAllCommodityHistory", async () => {
    vi.stubEnv("VITE_PLATFORM_API_URL", "http://localhost:8080");
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const page = url.includes("page=2") ? 2 : 1;
      const body = url.includes("/economics/history")
        ? {
            indicatorCode: "BR_SELIC_TARGET",
            names: { "pt-BR": "Selic" },
            unit: "%",
            frequency: "daily",
            provider: "BCB/SGS",
            attribution: "BCB",
            page,
            pageSize: 200,
            totalItems: 250,
            points: [{ referenceDate: page === 1 ? "2025-01-01" : "2026-01-01", value: "13.25" }],
          }
        : url.includes("/commodities/history")
          ? {
              code: "EIA_BRENT_SPOT",
              canonicalId: "CMDTY:EU:BRENT_SPOT",
              names: { "pt-BR": "Petróleo Brent" },
              category: "Energy",
              unit: "USD/barril",
              currency: "USD",
              priceType: "Spot",
              frequency: "daily",
              provider: "EIA Open Data v2",
              attribution: "Source: U.S. Energy Information Administration (EIA)",
              page,
              pageSize: 200,
              totalItems: 250,
              points: [{ referenceDate: page === 1 ? "2025-01-01" : "2026-12-15", value: "83.33" }],
            }
          : {
              base: "USD",
              quote: "BRL",
              provider: "BCB/PTAX",
              granularity: "daily",
              page,
              pageSize: 200,
              totalItems: 250,
              points: [{ referenceDate: page === 1 ? "2025-01-01" : "2026-01-01", rate: "5.50" }],
            };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("@/services/platformApi");
    const econ = await mod.platformApi.getAllEconomicHistory("BR_SELIC_TARGET", "2024-01-01", "2026-01-01");
    expect(econ.points).toHaveLength(2);

    const fx = await mod.platformApi.getAllHistoricalRates("USD", "BRL", "2025-01-01", "2026-01-01");
    expect(fx.points).toHaveLength(2);

    const commodity = await mod.platformApi.getAllCommodityHistory("EIA_BRENT_SPOT", "2024-01-01", "2026-12-18");
    expect(commodity.points).toHaveLength(2);
    expect(commodity.points[1].referenceDate).toBe("2026-12-15");
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
