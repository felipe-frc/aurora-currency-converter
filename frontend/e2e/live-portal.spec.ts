import { expect, test } from "@playwright/test";

const IS_LIVE = Boolean(process.env.PLAYWRIGHT_BASE_URL);

test.describe("Aurora FX 3.0 — Live Full-Stack Financial Homologation (Real Docker Stack)", () => {
  test.skip(!IS_LIVE, "Runs against live Docker stack when PLAYWRIGHT_BASE_URL=http://localhost:3000 is set.");
  test.setTimeout(90_000);

  test("1-5. Overview, FX, Economics, Commodities, Calendar render real normalized data without financial errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const api500s: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.stack ?? err.message));
    page.on("response", (res) => {
      if (res.url().includes("localhost:8080") && res.status() >= 500) {
        api500s.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Overview
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Observatório financeiro global/i })).toBeVisible();
    await expect(page.getByLabel("Explorar país ou território")).toBeEnabled({ timeout: 25_000 });
    const overviewText = await page.locator("main").innerText();
    expect(overviewText).not.toMatch(/\bNaN\b|\bInfinity\b|\bundefined\b/);
    // Ensure IC-Br is NEVER shown as BRL and US GDP never shown as 33056203 USD bilhões
    expect(overviewText).not.toMatch(/460,62\s*BRL/i);
    expect(overviewText).not.toMatch(/33\.?056\.?203/);

    // 2. FX Studio: batch conversion + CSV button + localization
    await page.getByRole("link", { name: /^Câmbio$/i }).click();
    await expect(page).toHaveURL(/\/fx$/);
    await page.getByRole("button", { name: /Converter para Cesta/i }).click();
    await expect(page.getByText("Direta").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("columnheader", { name: "Par" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Valor Convertido" })).toBeVisible();

    // 3. Economics: verify Selic daily precision (6 decimals), BEA GDP in trillions, Eurostat/IBGE/BIS
    await page.getByRole("link", { name: /^Economia$/i }).click();
    await expect(page).toHaveURL(/\/economics$/);
    await expect(page.getByText(/Taxa Selic Meta/i).first()).toBeVisible({ timeout: 25_000 });
    const econText = await page.locator("main").innerText();
    expect(econText).not.toMatch(/\bNaN\b|\bInfinity\b/);
    expect(econText).not.toMatch(/33\.?056\.?203/);
    expect(econText).not.toMatch(/24\.?665\.?201/);
    expect(econText).toMatch(/US\$\s*33,06\s*tri/i);
    expect(econText).toMatch(/0,050788/);

    // Filter US and EU
    await page.getByRole("button", { name: "EU", exact: true }).click();
    await expect(page.getByText(/Eurostat|BCE/i).first()).toBeVisible({ timeout: 10_000 });

    // 4. Commodities: verify EIA Brent/WTI/Henry Hub + World Bank Gold + IC-Br pts (NEVER BRL!)
    await page.getByRole("link", { name: /^Commodities$/i }).click();
    await expect(page).toHaveURL(/\/commodities$/);
    await expect(page.getByText(/IC-Br Total/i).first()).toBeVisible({ timeout: 25_000 });
    const cmdText = await page.locator("main").innerText();
    expect(cmdText).toMatch(/Brent/i);
    expect(cmdText).toMatch(/WTI/i);
    expect(cmdText).toMatch(/Henry Hub/i);
    expect(cmdText).toMatch(/Ouro/i);
    expect(cmdText).not.toMatch(/460,62\s*BRL/i);
    expect(cmdText).not.toMatch(/452,44\s*BRL/i);
    expect(cmdText).toMatch(/pts/);
    const ironRow = page.getByRole("heading", { name: /^Minério de Ferro/i }).first().locator("..");
    await expect(ironRow).toContainText("/dmt");
    await expect(ironRow).not.toContainText("dmtu");
    await ironRow.click();
    await expect(page.getByText("USD/dmt", { exact: false }).last()).toBeVisible();
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: /Exportar CSV/i }).click();
    const csvStream = await (await downloadEvent).createReadStream();
    const csvChunks: Buffer[] = [];
    for await (const chunk of csvStream!) csvChunks.push(Buffer.from(chunk));
    const csv = Buffer.concat(csvChunks).toString("utf8");
    expect(csv).toContain("USD/dmt");
    expect(csv).not.toContain("dmtu");

    // 5. International Calendar: verify multi-country events + filters + timezone change
    await page.getByRole("link", { name: /^Calendário$/i }).click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.getByRole("columnheader", { name: /Divulgação/i })).toBeVisible({ timeout: 25_000 });
    await page.locator('select[aria-label*="País" i]').selectOption("US");
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 15_000 });
    await page.locator('select[aria-label*="Fuso" i]').selectOption("UTC");
    await expect(page.getByRole("columnheader", { name: /UTC/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(api500s).toEqual([]);
  });

  test("6. All 6 Financial Calculators execute live with R$ formatting and elapsed-months axis", async ({
    page,
  }) => {
    await page.goto("/calculators");
    await expect(page.getByRole("heading", { name: /Calculadoras/i })).toBeVisible();

    // 1) Compound Interest — Homologated case: 10k + 500/m @ 12% a.a. x 24m = R$ 25.949,29
    await page.getByRole("button", { name: "Calcular" }).click();
    await expect(page.getByText(/R\$\s*25\.949,29/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/R\$\s*22\.000,00/).first()).toBeVisible();
    await expect(page.getByText(/R\$\s*3\.949,29/).first()).toBeVisible();
    await expect(page.getByText(/Meses decorridos \(0 a 24\)/i)).toBeVisible();
    const ciText = await page.locator("main").innerText();
    expect(ciText).not.toContain("25949.29 BRL");

    // 2) Dated fixed income with mixed brackets: independent Decimal reference (ACT/365F).
    await page.getByRole("tab", { name: /Renda Fixa/i }).click();
    await page.getByRole("combobox", { name: "Indexador", exact: true }).selectOption("Prefixed");
    await page.getByLabel("Data inicial (liquidação)", { exact: true }).fill("2025-01-01");
    await page.getByLabel("Taxa / % CDI / Spread", { exact: true }).fill("12");
    await page.getByLabel("Aporte mensal (R$)", { exact: true }).fill("500");
    const fiEvent = page.waitForResponse((r) => r.url().endsWith("/calculators/fixed-income") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Calcular" }).click();
    const fi = await (await fiEvent).json();
    expect(fi.netFinalBalance).toBe("25314.58");
    expect(fi.estimatedTax).toBe("638.04");
    expect(fi.lots.some((l: { taxRatePercent: string }) => Number(l.taxRatePercent) === 15)).toBe(true);
    expect(fi.lots.some((l: { taxRatePercent: string }) => Number(l.taxRatePercent) === 22.5)).toBe(true);
    expect(fi.evolution.at(-1).balance).toBe(fi.netFinalBalance);
    await expect(page.getByText(/R\$\s*25\.314,58/).first()).toBeVisible();
    await expect(page.getByText("Saldo Líquido", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Meses decorridos/i).first()).toBeVisible();

    // 3) Compare Scenarios
    await page.getByRole("tab", { name: /Comparar Cenários/i }).click();
    await page.getByLabel("Data inicial (liquidação)", { exact: true }).fill("2025-01-01");
    await page.getByLabel("Aporte mensal (R$)", { exact: true }).fill("500");
    const cmpEvent = page.waitForResponse((r) => r.url().endsWith("/calculators/compare-investments") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Calcular" }).click();
    const comparison = await (await cmpEvent).json();
    expect(comparison.scenarios.map((s: { netFinalBalance: string }) => s.netFinalBalance)).toEqual(["38320.13", "38663.81", "37601.60"]);
    await expect(page.getByText(/LCI\/LCA 90% CDI/i)).toBeVisible({ timeout: 15_000 });

    // 4) Real IPCA Inflation Correction
    await page.getByRole("tab", { name: /Inflação/i }).click();
    await page.getByLabel("Data final", { exact: true }).fill("2025-12-01");
    await page.getByRole("button", { name: "Calcular" }).click();
    await expect(page.getByText(/Valor Corrigido \(IPCA\)/i)).toBeVisible({ timeout: 20_000 });

    // 5) Real Return (Fisher): 13.5% nominal, 4.5% inflation -> 8.61%
    await page.getByRole("tab", { name: /Rentabilidade Real/i }).click();
    await page.getByRole("button", { name: "Calcular" }).click();
    await expect(page.getByText("8,61%")).toBeVisible({ timeout: 15_000 });

    // 6) International Purchase (3.5% IOF Decreto 12.499/2025)
    await page.getByRole("tab", { name: /Compras Internacionais/i }).click();
    await expect(page.getByText(/Decreto nº 12\.499\/2025/i)).toBeVisible();
    await page.getByRole("button", { name: "Calcular" }).click();
    await expect(page.getByText(/Custo Total/i)).toBeVisible({ timeout: 15_000 });
  });

  test("7-15. Markets (BR CVM DFP, Global SEC EDGAR, Indices, Crypto Coin Metrics), Search, Favorites, Sources, Language, Theme, Mobile", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.stack ?? err.message));

    // 7. BR Equities: CVM Petrobras deduplicated (1 row for 9512) + DFP/ITR fundamentals loaded + NO misleading unavailable banner
    await page.goto("/markets/br-equities");
    await expect(page.getByText(/PETRÓLEO BRASILEIRO/i).first()).toBeVisible({ timeout: 25_000 });
    const petroRows = page.locator("tbody tr", { hasText: "33.000.167/0001-01" });
    await expect(petroRows).toHaveCount(1);
    await expect(page.getByText(/Módulo indisponível por governança/i)).toHaveCount(0);
    await expect(page.getByText(/Receita Líquida/i)).toBeVisible({ timeout: 35_000 });

    // 8. Global Equities: SEC EDGAR Apple Inc. live XBRL fundamentals
    await page.goto("/markets/global-equities");
    await expect(page.getByText(/Apple Inc\./i)).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/CIK 0000320193/i)).toBeVisible();

    // 9. Indices
    await page.goto("/markets/indices");
    await expect(page.getByText(/FOREXCOM/i).first()).toBeVisible();
    await expect(page.locator("main .tradingview-widget-container iframe").first()).toBeVisible({ timeout: 25_000 });

    // 10. Crypto powered by Coin Metrics Community API (CC BY-NC 4.0) alongside TradingView widgets.
    await page.goto("/markets/crypto");
    await expect(page.getByRole("cell", { name: /Bitcoin/i })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole("cell", { name: /Solana/i })).toBeVisible();
    await expect(page.getByText(/CC BY-NC 4\.0/i).first()).toBeVisible();
    await expect(page.locator("main .tradingview-widget-container iframe").first()).toBeVisible({ timeout: 25_000 });

    const crypto = await page.request.get("http://localhost:8080/api/v1/markets/crypto");
    const cryptoData = await crypto.json();
    expect(cryptoData.isAvailable).toBe(true);
    expect(cryptoData.provider.slug).toBe("coinmetrics");
    expect(cryptoData.provider.allowsRedistribution).toBe(true);
    expect(cryptoData.items.length).toBe(11);
    const solItem = cryptoData.items.find((i: { symbol: string }) => i.symbol === "SOL");
    expect(solItem).toBeTruthy();
    expect(solItem.marketCap).toBeNull();
    expect(Number(solItem.volume)).toBeGreaterThan(0);

    // Verify 90D and 365D history chart switching + asset selection + filter
    await expect(page.getByText(/BTC — Histórico Diário 30D/i)).toBeVisible({ timeout: 25_000 });
    await page.getByRole("button", { name: "365D", exact: true }).click();
    await expect(page.getByText(/BTC — Histórico Diário 365D/i)).toBeVisible({ timeout: 25_000 });
    await page.getByRole("row", { name: /Solana/i }).click();
    await expect(page.getByText(/SOL — Histórico Diário 365D/i)).toBeVisible({ timeout: 25_000 });

    // Confirm CoinGecko remains LicenseRestricted with zero programmatic usage
    const provRes = await page.request.get("http://localhost:8080/api/v1/providers");
    const provList = (await provRes.json()).items;
    const cg = provList.find((p: { slug: string }) => p.slug === "coingecko");
    expect(cg.configurationState).toBe("LicenseRestricted");

    // 11. Favorite BTC and verify persistence across reload on /favorites
    await page.getByRole("button", { name: /Favoritar BTC/i }).click();
    await page.goto("/favorites");
    await expect(page.getByRole("heading", { name: "BTC", exact: true })).toBeVisible();
    await expect(page.getByText("CRYPTO:GLOBAL:BTC")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "BTC", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Remover BTC/i }).click();

    // 12. Sources & Governance: separates Config from Operational Health
    await page.goto("/sources");
    await expect(page.getByText(/Config:/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Operacional/i).first()).toBeVisible();

    // 13. Global search: finds accent-insensitive query and navigates
    await page.locator('[data-toggle="search"]').click();
    const search = page.getByRole("searchbox").first();
    await search.fill("Petroleo");
    await expect(page.getByRole("region", { name: "Resultados da pesquisa" })).toBeVisible({ timeout: 15_000 });
    await search.fill("");

    // 14 & 15. Language toggle (EN-US) & Theme toggle + Mobile viewport check
    await page.locator('button[aria-label*="idioma" i], button[aria-label*="language" i]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
    await page.locator('button[aria-label*="tema" i], button[aria-label*="theme" i]').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("navigation", { name: "Portal navigation" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    expect(pageErrors).toEqual([]);
  });
  test("Short-term IOF and per-lot net result remain usable on mobile in English", async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/calculators");
    await page.locator('button[aria-label*="idioma" i]').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("tab", { name: /Fixed Income/i }).click();
    await page.getByRole("combobox", { name: "Product type", exact: true }).selectOption("Prefixed");
    await page.getByLabel("Start date (settlement)", { exact: true }).fill("2025-01-01");
    await page.getByLabel("Redemption (optional, within horizon)", { exact: true }).fill("2025-01-16");
    await page.getByRole("spinbutton", { name: "Term (months)", exact: true }).fill("1");
    await page.getByLabel("Rate / % CDI / Spread", { exact: true }).fill("12");
    const responseEvent = page.waitForResponse((r) => r.url().endsWith("/calculators/fixed-income") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Calculate", exact: true }).click();
    const result = await (await responseEvent).json();
    expect(result.estimatedIof).toBe("23.34");
    expect(result.estimatedTax).toBe("5.25");
    expect(result.netFinalBalance).toBe("10018.09");
    await expect(page.getByText(/10,018.09/).first()).toBeVisible();
    await page.getByText("Applications and taxes by lot", { exact: true }).click();
    await expect(page.getByRole("cell", { name: "15", exact: true })).toBeVisible();
    await page.locator('button[aria-label*="theme" i]').click();
    await expect(page.locator("html")).toHaveClass(/light/);
    if (process.env.AURORA_E2E_CAPTURE === "1")
      await page.screenshot({ path: testInfo.outputPath("fixed-income-mobile.png"), fullPage: true });
    expect(errors).toEqual([]);
  });

  test("Observatory keeps one scene, country panel, real histories and responsive accessible controls", async ({ page }, testInfo) => {
    const errors: string[] = [], requests: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => { if (request.url().includes("/observatory/")) requests.push(request.url()); });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/");
    const selector = page.getByLabel("Explorar país ou território");
    await expect(selector).toBeEnabled();
    await expect(page.locator(".portal-footer")).toHaveCount(0);
    await page.getByLabel("Indicador econômico").click();
    await expect(page.getByRole("option")).toHaveCount(8);
    await page.keyboard.press("Escape");
    await page.locator(".observatory-globe-stage canvas, .observatory-compatibility svg").waitFor();
    const count = requests.length;
    for (const [x, y] of [[500, 350], [600, 400], [800, 450], [650, 600]]) await page.mouse.move(x, y);
    expect(requests.length).toBe(count);
    await selector.click();
    await page.getByRole("combobox", { name: "Pesquisar país ou território", exact: true }).fill("BRA");
    await page.keyboard.press("Enter");
    const panel = page.locator(".observatory-panel");
    await expect(panel.getByRole("heading", { name: "Brasil", exact: true })).toBeVisible();
    await expect(panel.getByText("PIB nominal · histórico anual", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(panel.locator(".observatory-metric-lead")).toContainText("WorldBank");
    await panel.evaluate(el => { el.setAttribute("data-persistence", "same-panel"); });
    await page.getByRole("tab", { name: "Perfil do País" }).click();
    await expect(panel).toContainText("Investimento direto");
    await expect(panel).toContainText("reservas são estoques");
    await selector.click();
    await page.getByRole("combobox", { name: "Pesquisar país ou território", exact: true }).fill("USA");
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("heading", { name: "Estados Unidos", exact: true })).toBeVisible();
    await expect(panel).toHaveAttribute("data-persistence", "same-panel");
    await expect(page.getByRole("tab", { name: "Perfil do País" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Visão Econômica" }).click();
    await expect(panel).toContainText("PIB per capita");
    expect(await panel.innerText()).not.toMatch(/NaN|Infinity|undefined/);
    if (process.env.AURORA_E2E_CAPTURE === "1") await page.screenshot({ path: testInfo.outputPath("observatory-country.png"), fullPage: true });
    await page.getByRole("button", { name: "Fechar painel econômico" }).click();
    await expect(panel).toHaveCount(0);
    await expect(selector).toBeFocused();
    for (const width of [1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.getByRole("button", { name: /Alterar idioma/ }).click();
    await expect(page.getByRole("heading", { name: "Global financial observatory", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /theme/i }).click();
    await expect(page.locator("html")).toHaveClass(/light/);
    expect(errors).toEqual([]);
  });
});
