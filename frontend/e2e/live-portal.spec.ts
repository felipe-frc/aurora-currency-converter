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
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.url().includes("localhost:8080") && res.status() >= 500) {
        api500s.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Overview
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Panorama Financeiro/i })).toBeVisible();
    await expect(page.getByText("USD/BRL").first()).toBeVisible({ timeout: 25_000 });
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

    // 2) Fixed Income
    await page.getByRole("tab", { name: /Renda Fixa/i }).click();
    await page.getByRole("button", { name: "Calcular" }).click();
    await expect(page.getByText(/Saldo Líquido/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Meses decorridos/i).first()).toBeVisible();

    // 3) Compare Scenarios
    await page.getByRole("tab", { name: /Comparar Cenários/i }).click();
    await page.getByRole("button", { name: "Calcular" }).click();
    await expect(page.getByText(/LCI\/LCA 90% CDI/i)).toBeVisible({ timeout: 15_000 });

    // 4) Real IPCA Inflation Correction
    await page.getByRole("tab", { name: /Inflação/i }).click();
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

  test("7-15. Markets (BR CVM DFP, Global SEC EDGAR, Indices, Crypto CoinGecko), Search, Favorites, Sources, Language, Theme, Mobile", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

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

    // 10. Crypto: CoinGecko live formatted prices + compact volume/mcap + mandatory attribution link + NO CSV export
    await page.goto("/markets/crypto");
    await expect(page.getByText("BTC").first()).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/Data provided by CoinGecko/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Exportar CSV/i })).toHaveCount(0);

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
    const search = page.getByRole("searchbox").first();
    await search.fill("Petroleo");
    await expect(page.getByRole("listbox")).toBeVisible({ timeout: 15_000 });
    await search.fill("");

    // 14 & 15. Language toggle (EN-US) & Theme toggle + Mobile viewport check
    await page.locator('button[aria-label*="idioma" i], button[aria-label*="language" i]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
    await page.locator('button[aria-label*="tema" i], button[aria-label*="theme" i]').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: "Toggle navigation menu" })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
