import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { expect, test } from "@playwright/test";
import { brazil, countryPanel, geography, observation, snapshot } from "../src/test/observatoryFixtures";

// Reuse existing contract fixtures. No fixture, mock or generated financial data enters the application bundle.
function contractFixtures(): Record<string, unknown> {
  const source = readFileSync(new URL("../src/test/PortalInteractive.test.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile("PortalInteractive.test.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const values: Record<string, unknown> = { brazil, geography, snapshot }, fixtures: Record<string, unknown> = {};
  const evaluate = (node: ts.Node) => runInNewContext(ts.transpileModule(`(${node.getText(ast)})`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, values, { timeout: 500 });
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && (ts.isObjectLiteralExpression(node.initializer) || ts.isArrayLiteralExpression(node.initializer))) {
      try { values[node.name.text] = evaluate(node.initializer); } catch { /* Nonfixture local state is intentionally ignored. */ }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "mockResolvedValue" && ts.isCallExpression(node.expression.expression)) {
      const name = node.expression.expression.arguments[1];
      if (name && ts.isStringLiteral(name) && !fixtures[name.text]) {
        try { fixtures[name.text] = evaluate(node.arguments[0]); } catch { /* Explicit unavailable states cover nonstatic responses. */ }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return fixtures;
}
const fixtures = contractFixtures();
const catalogue = JSON.parse(readFileSync(new URL("../../backend/src/Aurora.Application/Observatory/Data/world-countries.json", import.meta.url), "utf8")) as typeof geography;
// Isolated series to exercise both canvas charts and the full KPI grid.
function overviewFixture() {
  const panel = countryPanel();
  const metrics = [
    ["growth", "Crescimento real", "Real growth", "3"],
    ["inflation", "Inflação", "Inflation", "4.5"],
    ["policyRate", "Taxa de juros", "Policy rate", "11"],
    ["unemployment", "Desemprego", "Unemployment", "7"],
  ];
  for (const [id, namePt, nameEn, value] of metrics) {
    panel.definitions.push({ ...snapshot.indicator, namePt, nameEn, id, scale: "linear", unit: "%", sourceCode: id, methodology: "Playwright fixture" });
    panel.indicators[id] = { ...observation, unit: "%", value, provider: "Playwright fixture", sourceSeries: id };
  }
  panel.gdpHistory.unshift(...[1800, 1720, 2010, 1900, 1870, 1480, 1650].map((billions, i) => ({
    ...observation, value: String(billions * 1e9), period: String(2016 + i), referenceDate: `${2016 + i}-12-31`,
  })));
  return panel;
}

const sampleCountries = catalogue.countries.filter(country => country.iso3 in snapshot.values);
const routes = ["/", "/fx", "/economics", "/commodities", "/calendar", "/calculators", "/markets/br-equities", "/markets/global-equities", "/markets/indices", "/markets/crypto", "/favorites", "/sources"];
const widths = [1920, 1440, 1366, 768, 390];

test.describe("Modern Financial design system", () => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Uses the configured, production-built frontend with isolated test fixtures.");
  test.setTimeout(180000);
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { document.documentElement.dataset.copiedResult = text; } } }));
    await page.route("**/api/v1/**", async route => {
      const url = new URL(route.request().url()), path = url.pathname;
      let result: unknown;
      if (path.endsWith("/observatory/geography")) result = catalogue;
      else if (path.endsWith("/observatory/snapshot")) {
        const id = url.searchParams.get("indicator")!;
        result = id === "population" ? { ...snapshot, countries: sampleCountries, indicator: { ...snapshot.indicator, id, sourceCode: "SP.POP.TOTL", kind: "estimate", unit: "persons" }, values: Object.fromEntries(Object.entries(snapshot.values).map(([iso, value]) => [iso, { ...value, value: iso === "BRA" ? "212000000" : "340000000", sourceSeries: "SP.POP.TOTL", kind: "estimate", unit: "persons" }])) } : {
          ...snapshot, countries: sampleCountries, indicator: snapshot.layers.find(layer => layer.id === id) ?? snapshot.indicator,
        };
      } else if (path.includes("/observatory/countries/")) {
        const country = catalogue.countries.find(item => item.iso3 === path.split("/").pop()) ?? brazil;
        const tab = url.searchParams.get("tab") ?? "overview";
        const panel = countryPanel(country, tab);
        result = country.iso3 === "BRA" && tab === "overview" ? { ...overviewFixture(), country } :
          tab === "overview" ? { ...panel, indicators: { gdp: null, population: null }, gdpHistory: [] } : panel;
      } else if (path.endsWith("/convert/batch")) result = fixtures.convertBatch;
      else if (path.endsWith("/convert")) result = { ...route.request().postDataJSON(), ...(fixtures.requestPlatformConversion as object) };
      else if (path.includes("/rates/history")) {
        const original = fixtures.getHistoricalRates as { base: string; quote: string; points: { referenceDate: string; rate: string }[] } | undefined;
        if (original) result = { ...original, base: url.searchParams.get("base"), quote: url.searchParams.get("quote"), points: original.points.map(point => ({ ...point, rate: original.base === url.searchParams.get("base") ? point.rate : String(1 / Number(point.rate)) })) };
      } else if (path.includes("/rates/latest")) result = fixtures.getLatestRates;
      else if (path.includes("/economics/history")) result = fixtures.getEconomicHistory;
      else if (path.includes("/economics/indicators")) result = fixtures.getEconomicIndicators;
      else if (path.includes("/commodities") && path.includes("history")) result = fixtures.getCommodityHistory;
      else if (path.includes("/commodities")) result = fixtures.getCommodities;
      else if (path.includes("/calendar")) result = fixtures.getCalendarEvents;
      else if (path.includes("/providers")) result = fixtures.getProviders;
      else if (path.endsWith("/fundamentals/br")) result = fixtures.searchBrCompanies;
      else if (path.includes("/fundamentals/br/")) result = fixtures.getBrFundamentals;
      else if (path.includes("/fundamentals/us/")) result = fixtures.getUsFundamentals;
      else if (/^\/api\/v1\/markets\/[^/]+\/[^/]+$/.test(path)) result = fixtures.getMarketAssetDetail;
      else if (path.includes("/markets/")) result = fixtures.getMarketCategory;
      else if (path.includes("/search")) result = fixtures.searchAssets;
      else if (path.includes("/calculators/")) {
        const key: Record<string, string> = { "compound-interest": "calculateCompoundInterest", "fixed-income": "simulateFixedIncome", "compare-investments": "compareInvestments", inflation: "calculateInflation", "real-return": "calculateRealReturn", "international-purchase": "calculateInternationalPurchase" };
        result = fixtures[key[path.split("/").pop()!]];
      }
      if (result === undefined) return route.fulfill({ status: 503, json: { errorCode: "fixture_unavailable", detail: "Test fixture unavailable" } });
      return route.fulfill({ json: Array.isArray(result) ? { items: result } : result });
    });
    await page.route("**/embed-widget-*.js", route => route.fulfill({ contentType: "text/javascript", body: `(() => {const config=JSON.parse(document.currentScript.textContent);const frame=document.createElement('iframe');frame.title='TradingView integration fixture';frame.style.cssText='display:block;width:100%;height:'+Number(config.height||78)+'px;border:0';frame.srcdoc='<body style="background:#161d26;color:#a3b2c4;font:13px system-ui;padding:16px">TradingView — integration fixture · '+(config.symbol||'Market overview')+'</body>';document.currentScript.parentElement.append(frame);})();` }));
  });

  test("all pages retain navigation, responsive composition, themes and functional results", async ({ page }, testInfo) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const path of routes.filter(path => !process.env.DESIGN_PATHS || process.env.DESIGN_PATHS.split(",").includes(path))) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await expect(page.locator("main h1")).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      if (path === "/") {
        const scene = page.locator(".observatory-globe-stage");
        await expect(scene).toHaveAttribute("data-lights", /2048|4096/, {timeout: 20000});
        await expect(scene).toHaveAttribute("data-terrain", /2048|4096/);
        await expect(scene).toHaveAttribute("data-complete","true");
        await expect(scene).toHaveAttribute("data-fps", /.+/, {timeout: 12000});
        console.log("Earth", await scene.evaluate(el => ({ ...((el as HTMLElement).dataset) })));
        await page.screenshot({path:testInfo.outputPath("earth.png")});
        const calls: string[] = [];
        page.on("request", request => { if (request.url().includes("/api/v1/observatory/")) calls.push(request.url()); });
        await page.emulateMedia({ reducedMotion: "no-preference" });
        const rotate = page.getByRole("button", { name: "Pausar ou retomar rotação" });
        await expect(rotate).toHaveAttribute("aria-pressed", "true");
        await page.waitForTimeout(2400);
        console.log("Rotation", await scene.evaluate(el => ({ ...((el as HTMLElement).dataset) })));
        await rotate.click();
        await expect(rotate).toHaveAttribute("aria-pressed", "false");
        await page.getByRole("button", { name: "Aproximar globo" }).click();
        await scene.locator("canvas").press("ArrowRight");
        await page.getByRole("button", { name: "Restaurar visão global" }).click();
        await page.waitForTimeout(1000);
        expect(calls).toEqual([]);
        await page.getByRole("combobox", { name: "Explorar país ou território", exact: true }).click();
        await page.getByRole("combobox", { name: "Pesquisar país ou território", exact: true }).fill("BRA");
        await page.keyboard.press("Enter");
        await expect(page.locator(".observatory-panel")).toBeVisible();
        await expect(page.locator(".observatory-metric-lead")).toBeVisible();
        await expect(page.locator(".country-trend canvas").first()).toBeVisible();
        await expect(page.locator(".observatory-leader")).toHaveCSS("opacity", "1");
        await page.waitForTimeout(1050);
        await page.screenshot({path:testInfo.outputPath("brasil.png")});
        await page.emulateMedia({ reducedMotion: "reduce" });
        for (const tab of ["indicators", "markets", "profile", "overview"]) {
          await page.locator(`#observatory-tab-${tab}`).click();
          await expect(page.locator(".observatory-panel-body")).not.toBeEmpty();
        }
      }
      if (path === "/fx") {
        await expect(page.getByLabel("Valor convertido")).not.toHaveText("—");
        await page.getByRole("button", { name: "Copiar resultado", exact: true }).click();
        await expect(page.locator(".fx-copy-status")).toHaveText("Resultado copiado");
        expect(await page.locator("html").getAttribute("data-copied-result")).toBeTruthy();
        await expect(page.getByRole("button", { name: "Converter", exact: true })).toHaveCount(0);
        await page.locator("#amount").fill("120");
        await page.locator("#amount").fill("125");
        await expect(page.locator(".fx-conversion-log")).toBeVisible();
        await page.locator("#amount").fill("125.0");
        await page.waitForTimeout(820);
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem("currency_history") ?? "[]").length)).toBe(1);
        const height = (await page.locator(".fx-history").boundingBox())!.height;
        await page.locator(".fx-conversion-log > summary").click();
        expect((await page.locator(".fx-history").boundingBox())!.height).toBe(height);
        await page.getByRole("button", { name: "Favoritar histórico BRL/USD", exact: true }).click();
      }
      if (["/economics", "/commodities"].includes(path)) {
        await page.getByRole("button", { name: /Favoritar/ }).first().click();
      }
      if (path === "/calculators") {
        const tabs = page.getByRole("tab");
        await expect(tabs).toHaveCount(6);
        for (let index = 0; index < await tabs.count(); index++) {
          await tabs.nth(index).click();
          const calculate = page.locator(".calculator-parameters .action-primary").first();
          await expect(calculate).toBeEnabled(); await calculate.click();
          await expect(page.locator(".calculator-results .calculator-ready")).toHaveCount(0);
          await page.setViewportSize({ width: 390, height: 844 });
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `calculator ${index} mobile`).toBe(true);
        }
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : width === 768 ? 1024 : width === 1366 ? 768 : 900 });
        for (const theme of ["dark", "light"]) {
          const dark = await page.locator("html").evaluate(el => el.classList.contains("dark"));
          if (dark !== (theme === "dark")) await page.locator(".portal-theme").click();
          const overflow = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll("main *")].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 12).map(el => ({ tag: el.tagName, cls: el.className, width: el.getBoundingClientRect().width, right: el.getBoundingClientRect().right })) }));
          expect(overflow.document <= overflow.width + 1, `${path} ${width} ${theme}: ${JSON.stringify(overflow.offenders)}`).toBe(true);
          await expect(page.locator(".portal-nav-items > a")).toHaveCount(5);
          if (path === "/fx") {
            const contained = await page.locator(".fx-currency-trigger").evaluateAll(buttons => buttons.every(button => {
              const outer = button.getBoundingClientRect();
              return [...button.querySelectorAll(".fx-currency-identity > *")].every(child => { const box = child.getBoundingClientRect(); return box.top >= outer.top && box.bottom <= outer.bottom + 1; });
            }));
            expect(contained, `currency names ${width} ${theme}`).toBe(true);
          }
          if (path.startsWith("/markets/")) {
            await page.locator(".market-chart-region").scrollIntoViewIfNeeded();
            await expect(page.locator(".market-chart-region iframe")).toBeVisible();
          }
          if (path === "/") {
            await page.getByRole("tab", { name: "Análise Mundial", exact: true }).click();
            await expect(page.locator(".observatory-ranking")).toBeVisible();
            await page.getByRole("button", { name: "População", exact: true }).click();
            await expect(page.locator(".observatory-distribution svg")).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `analysis ${width} ${theme}`).toBe(true);
            if (width === 1440 && theme === "dark") await page.screenshot({path:testInfo.outputPath("analysis.png")});
            await page.getByRole("tab", { name: "Observatório", exact: true }).click();
            await expect(page.locator(".observatory-panel-header")).toBeVisible();
          }
          if ((width === 1440 && theme === "dark") || (width === 390 && theme === "light")) {
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.screenshot({ path: testInfo.outputPath(`${path.replaceAll("/", "_") || "overview"}-${width}-${theme}.png`), fullPage: true });
          }
        }
      }
      if (path === "/") {
        await expect(page.locator(".portal-footer")).toHaveCount(0);
        await page.setViewportSize({width:1366,height:768});
        await page.locator(".portal-theme").click();
        for (const iso of ["BLZ","GTM","HND","SLV","NIC","CRI","LUX","AND","LIE","MCO","SGP","MDV","BRB","PAN"]) {
          await page.locator('[data-toggle="search"]').click();
          await page.getByRole("searchbox").fill(iso);
          await page.locator("#portal-search-results button").filter({hasText:"· " + iso}).first().click();
          await expect(page.locator(".observatory-panel-header")).toContainText(iso);
        }
        await expect(page.locator(".observatory-leader")).toHaveCSS("opacity", "1");
        await expect(page.locator(".observatory-leader foreignObject")).toContainText("Panamá");
        await page.screenshot({path:testInfo.outputPath("panama.png")});
        await page.locator(".observatory-panel-header button").click();
        await expect(page.locator(".observatory-panel")).toHaveCount(0);
        const layer = page.getByRole("combobox", { name: "Indicador econômico", exact: true });
        await layer.click();
        await page.getByRole("option").nth(1).click();
        await expect(page.locator(".observatory-legend-title")).toContainText("gdpPerCapita");
        const menu = page.locator('[data-toggle="markets"]');
        await menu.click();
        await expect(page.locator("header a[href='/markets/indices']")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toBeFocused();
        await page.locator("#observatory-view-markets").click();
        await expect(page.locator(".observatory-world-analysis .widget-surface")).toHaveCount(4);
        await page.locator("#observatory-view-globe").click();
      }
      await page.locator(".portal-utilities > .portal-language").click();
      await expect(page.locator("html")).toHaveAttribute("lang","en-US");
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang","en-US");
      await expect(page.locator("main h1")).toHaveCount(1);
      await page.locator(".portal-utilities > .portal-language").click();
      await expect(page.locator("html")).toHaveAttribute("lang","pt-BR");
    }
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
    expect(errors).toEqual([]);
  });
});
