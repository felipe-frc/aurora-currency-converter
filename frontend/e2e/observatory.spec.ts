import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { brazil, countryPanel, geography, snapshot } from "../src/test/observatoryFixtures";

async function chooseCountry(page: Page, iso3: string) {
  await page.getByRole("combobox", { name: "Explorar país ou território", exact: true }).click();
  await page.getByRole("combobox", { name: "Pesquisar país ou território", exact: true }).fill(iso3);
  await page.keyboard.press("Enter");
}

test.describe("Deterministic observatory failures and GPU lifecycle", () => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Uses the configured local backend build with deterministic route fixtures.");
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/observatory/geography", route => route.fulfill({ json: geography }));
    await page.route("**/api/v1/observatory/snapshot?*", route => route.fulfill({ json: snapshot }));
    await page.route("**/api/v1/observatory/countries/*", route => {
      const url = new URL(route.request().url());
      return route.fulfill({ json: countryPanel(brazil, url.searchParams.get("tab") ?? "overview") });
    });
  });
  test("presents the native globe and controls while the economic snapshot is pending", async ({ page }) => {
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/v1/observatory/snapshot?*", async route => { await pending; await route.fulfill({ json: snapshot }); });
    await page.goto("/");
    await expect(page.locator(".observatory-globe-stage")).toHaveAttribute("data-ready", "true");
    await expect(page.getByText("Aguardando observações verificáveis.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Aproximar globo", exact: true })).toBeEnabled();
    await chooseCountry(page, "BRA");
    await expect(page.locator(".observatory-metric-lead")).toBeVisible();
    release();
    await expect(page.locator(".observatory-scale button")).toHaveCount(6);
    await expect(page.locator(".observatory-legend")).toContainText("Banco Mundial");
  });
  test("preserves financial states, cancels old queries and recovers country selection after context loss", async ({ page }) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByLabel("Explorar país ou território")).toBeEnabled();
    await chooseCountry(page, "BRA");
    await expect(page.locator(".observatory-metric-lead")).toContainText("2,18 tri");
    await expect(page.locator(".observatory-panel")).toContainText("Sem observação disponível");
    const canvas = page.locator(".observatory-globe-stage canvas");
    await canvas.waitFor();
    await canvas.evaluate(el => el.dispatchEvent(new Event("webglcontextlost", { cancelable: true })));
    await expect(page.getByText("Modo geográfico de compatibilidade", { exact: false })).toBeVisible();
    await page.locator('.observatory-compatibility path[aria-label="Brasil"]').focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".observatory-panel h2")).toHaveText("Brasil");
    await page.getByRole("button", { name: "Fechar painel econômico" }).click();
    await page.getByRole("button", { name: "Tentar 3D novamente" }).click();
    await canvas.waitFor();
    await page.getByRole("link", { name: "Economia", exact: true }).click();
    await expect(page.locator(".observatory-globe-stage canvas")).toHaveCount(0);
    await expect(page.locator(".portal-footer")).toBeVisible();
    expect(errors).toEqual([]);
  });
  test("keeps geography selectable when snapshot or country service fails and retries explicitly", async ({ page }) => {
    await page.route("**/api/v1/observatory/snapshot?*", route => route.fulfill({ status: 503, json: { title: "Unavailable" } }));
    await page.route("**/api/v1/observatory/countries/*", route => route.fulfill({ status: 503, json: { title: "Unavailable" } }));
    await page.goto("/");
    await expect(page.getByText("Snapshot indisponível; geografia preservada.")).toBeVisible();
    await chooseCountry(page, "BRA");
    await expect(page.getByText("Dados do país temporariamente indisponíveis.")).toBeVisible();
    await page.route("**/api/v1/observatory/countries/*", route => route.fulfill({ json: countryPanel() }));
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(page.locator(".observatory-metric-lead")).toContainText("2,18 tri");
  });
  test("disposes a pending external embed when navigating away without late script errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    let release: () => void = () => {};
    let delayed = new Promise<void>(resolve => { release = resolve; });
    const request = page.waitForRequest("**/embed-widget-ticker-tape.js");
    await page.route("**/embed-widget-ticker-tape.js", async route => {
      await delayed;
      // A transport fixture reproduces the official embed's parent replacement,
      // without requesting or fabricating any financial data.
      await route.fulfill({ contentType: "text/javascript", body: "window.__tickerRealmMarker=true; window.addEventListener('message',()=>document.body.dataset.listener='retained'); document.currentScript.parentElement.querySelector('.tradingview-widget-container__widget').textContent='Widget fixture';" }).catch(() => {});
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await request;
    await page.getByRole("button", { name: /tema/i }).click();
    await expect(page.locator("html")).toHaveClass(/light/); release();
    await expect(page.frameLocator(".market-ticker-frame > div > iframe").getByText("Widget fixture")).toBeVisible();
    expect(await page.evaluate(() => "__tickerRealmMarker" in window)).toBe(false);
    delayed = new Promise<void>(resolve => { release = resolve; });
    const nextRequest = page.waitForRequest("**/embed-widget-ticker-tape.js");
    await page.getByRole("button", { name: /tema/i }).click();
    await nextRequest;
    await page.getByRole("link", { name: "Câmbio", exact: true }).click();
    release();
    await page.waitForTimeout(300);
    await expect(page.locator(".market-ticker")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test("locates voluntarily using native permission and restores the global view without changing rotation preference", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: -14.8, longitude: -47.8, accuracy: 10 });
    await page.goto("/");
    const selector = page.getByLabel("Explorar país ou território");
    await expect(selector).toBeEnabled();
    await expect(selector).toContainText("Buscar país ou território");
    await expect(page.locator(".observatory-panel")).toHaveCount(0);
    await page.getByRole("button", { name: "Pausar ou retomar rotação" }).click();
    await page.getByRole("button", { name: "Minha localização", exact: true }).click();
    await expect(selector).toContainText("Brasil");
    await expect(page.locator(".observatory-panel h2")).toHaveText("Brasil");
    await expect(page.getByText("Localização identificada neste dispositivo.")).toBeVisible();
    await page.getByRole("button", { name: "Restaurar visão global" }).click();
    await expect(selector).toContainText("Buscar país ou território");
    await expect(page.locator(".observatory-panel")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Pausar ou retomar rotação" })).toHaveAttribute("aria-pressed", "false");
  });
  test("owns the Markets SDK document and discards a late chart script after country unmount", async ({ page }) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    let release: () => void = () => {};
    const delayed = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/embed-widget-advanced-chart.js", async route => {
      await delayed;
      await route.fulfill({ contentType: "text/javascript", body: "window.__marketRealmMarker=true; window.addEventListener('message',()=>document.body.dataset.owner='retained'); const el=document.currentScript.parentElement; el.style.height='260px'; el.querySelector('.tradingview-widget-container__widget').textContent='Chart transport fixture';" }).catch(() => {});
    });
    await page.goto("/"); await chooseCountry(page, "BRA");
    const pending = page.waitForRequest("**/embed-widget-advanced-chart.js");
    await page.getByRole("tab", { name: "Mercados" }).click();
    const host = page.locator(".observatory-panel .tradingview-widget-container");
    await host.scrollIntoViewIfNeeded(); await pending; release();
    await expect(page.frameLocator(".observatory-panel .tradingview-widget-container > iframe").getByText("Chart transport fixture")).toBeVisible();
    expect(await page.evaluate(() => "__marketRealmMarker" in window)).toBe(false);
    await page.getByRole("button", { name: "Fechar painel econômico" }).click();
    await expect(page.locator(".observatory-panel")).toHaveCount(0);
    // Repeat with the download still pending when the country is unmounted.
    let releaseLate: () => void = () => {};
    const late = new Promise<void>(resolve => { releaseLate = resolve; });
    await page.route("**/embed-widget-advanced-chart.js", async route => { await late; await route.fulfill({ contentType: "text/javascript", body: "document.currentScript.parentElement.replaceChildren(document.createElement('iframe'));" }).catch(() => {}); });
    await chooseCountry(page, "BRA");
    const lateRequest = page.waitForRequest("**/embed-widget-advanced-chart.js");
    await page.getByRole("tab", { name: "Mercados" }).click();
    await host.scrollIntoViewIfNeeded(); await lateRequest;
    await page.getByRole("link", { name: "Economia", exact: true }).click(); releaseLate();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => "__marketRealmMarker" in window)).toBe(false);
    expect(errors).toEqual([]);
  });
  test("ignores late location callbacks after manual selection and reports a blocked permission discreetly", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (ok: PositionCallback, fail: PositionErrorCallback) => {
        (window as unknown as { deliverLocation: () => void }).deliverLocation = () => ok({ coords: { latitude: -14.8, longitude: -47.8, accuracy: 10 } } as GeolocationPosition);
        (window as unknown as { denyLocation: () => void }).denyLocation = () => fail({ code: 1 } as GeolocationPositionError);
      } } });
    });
    await page.goto("/");
    const selector = page.getByLabel("Explorar país ou território"); await expect(selector).toBeEnabled();
    await page.getByRole("button", { name: "Minha localização", exact: true }).click();
    await chooseCountry(page, "USA");
    await page.evaluate(() => (window as unknown as { deliverLocation: () => void }).deliverLocation());
    await expect(selector).toContainText("Estados Unidos");
    await page.getByRole("button", { name: "Minha localização", exact: true }).click();
    await page.evaluate(() => (window as unknown as { denyLocation: () => void }).denyLocation());
    await expect(page.getByText("Permissão de localização negada. Use a seleção manual.")).toBeVisible();
    await expect(selector).toContainText("Estados Unidos");
  });
  test("fits desktop widths and heights, scrolls panel contents independently and stacks naturally on mobile", async ({ page }) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("/");
    await chooseCountry(page, "BRA");
    await expect(page.locator(".observatory-metric-grid")).toBeVisible();
    await expect(page.locator(".observatory-scale-labels")).toBeVisible();
    for (const [width, height] of [[1440, 900], [1254, 700], [1024, 600], [1920, 1080], [1080, 1920], [390, 844], [760, 600]]) {
      await page.setViewportSize({ width, height });
      const readLayout = () => page.evaluate(() => {
        const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect().toJSON();
        return { visual: rect(".observatory-visual"), side: rect(".observatory-sidebar"), panel: rect(".observatory-panel"), ticker: rect(".observatory-ticker"), scrollWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
      });
      let layout = await readLayout();
      await expect.poll(async () => {
        layout = await readLayout();
        return layout.scrollWidth <= width && (width < 1000 || layout.height <= height + 2);
      }).toBe(true);
      expect(layout.scrollWidth).toBeLessThanOrEqual(width);
      expect(await page.locator(".observatory-panel-body").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await page.locator(".observatory-scale-labels").evaluate(el => [...el.children].every(child => child.scrollWidth <= child.clientWidth + 1 && getComputedStyle(child).whiteSpace === "nowrap"))).toBe(true);
      if (width >= 1000) expect(await page.locator(".observatory-metric-grid").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(2);
      expect(layout.ticker.top).toBeGreaterThanOrEqual(layout.panel.bottom);
      expect(layout.visual.left >= layout.side.right - 1 || layout.visual.top >= layout.side.bottom).toBe(true);
      if (width >= 1000) {
        expect(layout.height).toBeLessThanOrEqual(height + 2);
        expect(layout.visual.right).toBeLessThanOrEqual(layout.panel.left);
        const tabsTop = (await page.locator(".observatory-tabs").boundingBox())!.y;
        await page.locator(".observatory-panel-body").evaluate(el => { el.scrollTop = el.scrollHeight; });
        expect((await page.locator(".observatory-tabs").boundingBox())!.y).toBeCloseTo(tabsTop);
      } else if (width < 760) expect(layout.visual.top).toBeGreaterThanOrEqual(layout.side.bottom);
      await expect.poll(() => page.evaluate(() => {
        const path = document.querySelector<SVGPathElement>(".observatory-leader path")!;
        const svg = path.ownerSVGElement!, panel = document.querySelector(".observatory-panel")!.getBoundingClientRect();
        const header = document.querySelector(".observatory-panel-header")!.getBoundingClientRect();
        if (!path.getAttribute("d") || svg.style.opacity !== "1") return false;
        const end = path.getPointAtLength(path.getTotalLength()), area = svg.getBoundingClientRect();
        return innerWidth >= 1000 ? Math.abs(end.x + area.left - panel.left) < 1 && Math.abs(end.y + area.top - (header.top + header.height / 2)) < 1 : Math.abs(end.y + area.top - panel.top) < 1;
      })).toBe(true);
    }
    expect(errors).toEqual([]);
  });
  test("renders one cursor-following tooltip above the canvas without financial hover requests", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", request => { if (/\/api\/v1\/observatory\/(snapshot|countries)/.test(request.url())) requests.push(request.url()); });
    await page.route("**/api/v1/observatory/geography", route => route.fulfill({ json: { ...geography, features: [{ ...geography.features[0], geometry: { type: "Polygon", coordinates: [[[-65, -35], [-65, 10], [-30, 10], [-30, -35], [-65, -35]]] } }] } }));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/"); await chooseCountry(page, "BRA");
    const canvas = page.locator(".observatory-globe-stage canvas"); await expect(canvas).toBeVisible();
    await expect(page.locator(".observatory-metric-lead")).toBeVisible();
    await expect(page.locator(".observatory-globe-stage")).toHaveAttribute("data-fps", /\d/);
    const bounds = (await canvas.boundingBox())!, count = requests.length;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toBeVisible(); await expect(tooltip).toContainText("Clique para explorar");
    await expect(tooltip.locator("body")).toHaveCount(0);
    const first = (await tooltip.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2 + 10, bounds.y + bounds.height / 2 + 10);
    await expect.poll(async () => (await tooltip.boundingBox())!.x).not.toBe(first.x);
    const box = (await tooltip.boundingBox())!, viewport = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width); expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(await tooltip.evaluate(el => el.matches(":popover-open"))).toBe(true);
    expect(requests.length).toBe(count);
    await page.mouse.move(0, 0); await expect(tooltip).not.toBeVisible();
    await page.mouse.move(bounds.x + bounds.width / 2 + 10, bounds.y + bounds.height / 2 + 10);
    await expect(tooltip).toBeVisible();
    await page.getByRole("button", { name: "Aproximar globo", exact: true }).click();
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width / 2 + 40, bounds.y + bounds.height / 2 + 20, { steps: 4 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Pausar ou retomar rotação", exact: true }).click();
    expect(requests.length).toBe(count);
  });
  test("searches territories by keyboard, keeps original flag proportions and highlights real scale bands locally", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const requests: string[] = [];
    page.on("request", request => { if (/\/api\/v1\/observatory\/(snapshot|countries)/.test(request.url())) requests.push(request.url()); });
    await page.goto("/");
    const selector = page.getByRole("combobox", { name: "Explorar país ou território", exact: true });
    await expect(selector).toBeEnabled();
    await selector.focus(); await page.keyboard.press("ArrowDown");
    const search = page.getByRole("combobox", { name: "Pesquisar país ou território", exact: true });
    await expect(search).toBeFocused(); await search.fill("BRA");
    await expect(page.getByRole("option")).toHaveCount(1);
    await expect(page.getByRole("option").locator("img")).toHaveAttribute("src", /^data:image\/png/);
    await page.keyboard.press("Enter"); await expect(selector).toContainText("Brasil");
    const selectedFlag = (await selector.locator(".observatory-flag").boundingBox())!;
    expect(selectedFlag.width / selectedFlag.height).toBeCloseTo(10 / 7, 1);
    const flag = page.locator(".observatory-panel-header .observatory-flag img");
    await expect.poll(() => flag.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    const flagBox = (await flag.boundingBox())!;
    expect(flagBox.width / flagBox.height).toBeCloseTo(10 / 7, 1);
    const legend = page.locator(".observatory-scale button");
    await expect(legend).toHaveCount(6);
    await expect(page.locator(".observatory-metric-lead")).toBeVisible();
    const count = requests.length;
    await legend.nth(2).focus(); await expect(legend.nth(2)).toHaveAttribute("aria-pressed", "true");
    await expect(legend.nth(1)).toHaveAttribute("data-muted", "true");
    await expect(page.locator(".observatory-band-range")).toContainText("US$");
    await expect(legend.nth(2)).not.toHaveAttribute("title");
    await expect(legend.nth(2)).toHaveAttribute("aria-describedby", await page.locator(".observatory-band-range").getAttribute("id") ?? "");
    const range = page.locator(".observatory-band-range");
    expect(await range.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe("rgb(255, 255, 255)");
    await page.keyboard.press("Escape"); await expect(legend.nth(2)).toHaveAttribute("aria-pressed", "false");
    expect(requests.length).toBe(count);
    await page.getByRole("combobox", { name: "Indicador econômico", exact: true }).click();
    await expect(page.getByRole("option")).toHaveCount(8);
    await page.keyboard.press("Escape");
  });
  test("reports a failed market SDK without mounting an inactive graph", async ({ page }) => {
    await page.route("**/embed-widget-advanced-chart.js", route => route.abort("failed"));
    await page.goto("/"); await chooseCountry(page, "BRA");
    await page.getByRole("tab", { name: "Mercados", exact: true }).click();
    await expect(page.getByText("Gráfico temporariamente indisponível.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "USD/BRL", exact: true }).click();
    await expect(page.locator(".observatory-panel .tradingview-widget-container")).toHaveCount(0);
    await expect(page.locator(".observatory-market-chart [aria-label='USD/BRL']")).toBeVisible();
  });

  test("pins every mapped market to its country even with a conflicting URL symbol", async ({ page }) => {
    const catalog = JSON.parse(readFileSync(new URL("../../backend/src/Aurora.Application/Observatory/Data/world-countries.json", import.meta.url), "utf8"));
    const centres = catalog.centres as (typeof geography.centres[number] & { market: { name: string; embed: "verified" | "restricted"; widgetSymbol?: string } })[];
    const countries = [...centres.map(centre => ({ ...brazil, iso3: centre.iso3, namePt: centre.iso3, nameEn: centre.iso3 })), { ...brazil, iso3: "ZZZ", namePt: "ZZZ", nameEn: "ZZZ" }];
    await page.route("**/api/v1/observatory/geography", route => route.fulfill({ json: { ...geography, countries, centres } }));
    await page.route("**/api/v1/observatory/countries/*", route => {
      const url = new URL(route.request().url()), iso = url.pathname.split("/").pop();
      const country = countries.find(item => item.iso3 === iso)!;
      const data = countryPanel(country, url.searchParams.get("tab") ?? "overview");
      return route.fulfill({ json: { ...data, centres: centres.filter(item => item.iso3 === iso).map(item => ({ ...item, symbol: "NASDAQ:AAPL" })), fx: [] } });
    });
    await page.route("**/embed-widget-advanced-chart.js", route => route.fulfill({ contentType: "text/javascript", body: "const cfg=JSON.parse(document.currentScript.textContent);window.__config=cfg;const frame=document.createElement('iframe');frame.srcdoc='<p>'+cfg.symbol+'</p>';document.currentScript.parentElement.append(frame);" }));
    await page.goto("/?tvwidgetsymbol=NASDAQ:AAPL");
    for (const centre of centres) {
      await chooseCountry(page, centre.iso3);
      await page.getByRole("tab", { name: "Mercados", exact: true }).click();
      const chart = page.locator(".observatory-panel .observatory-market-embed");
      const symbol = centre.market.widgetSymbol ?? centre.symbol;
      await expect(chart).toHaveAttribute("data-symbol", symbol);
      if (centre.market.embed === "restricted") {
        await expect(chart.getByRole("status")).toHaveText(`${centre.market.name}: indisponível para incorporação no TradingView.`);
        await expect(chart.locator("iframe")).toHaveCount(0);
        continue;
      }
      await expect.poll(() => chart.locator(".tradingview-widget-container > iframe").evaluate(frame => (frame as HTMLIFrameElement).contentWindow && ((frame as HTMLIFrameElement).contentWindow as Window & { __config?: { symbol: string; allow_symbol_change: boolean } }).__config)).toMatchObject({ symbol, allow_symbol_change: false });
      await expect(chart.locator(".tradingview-widget-container > iframe")).toHaveCount(1);
    }
    await chooseCountry(page, "ZZZ");
    await expect(page.locator(".observatory-market-embed").getByRole("status")).toHaveText("Índice verificado indisponível para esta economia.");
    await expect(page.locator(".observatory-market-embed iframe")).toHaveCount(0);
  });
  test("loads world analysis on demand and suspends the mounted WebGL scene", async ({ page }) => {
    const snapshots: string[] = [];
    page.on("request", request => { if (request.url().includes("/observatory/snapshot?")) snapshots.push(new URL(request.url()).searchParams.get("indicator")!); });
    await page.route("**/api/v1/observatory/snapshot?*", route => {
      const id = new URL(route.request().url()).searchParams.get("indicator")!;
      const indicator = id === "population" ? { ...snapshot.indicator, id, unit: "persons", kind: "estimate", sourceCode: "SP.POP.TOTL" } : snapshot.indicator;
      return route.fulfill({ json: { ...snapshot, indicator, values: Object.fromEntries(Object.entries(snapshot.values).map(([iso, value]) => [iso, { ...value, unit: indicator.unit, kind: indicator.kind, sourceSeries: indicator.sourceCode }])) } });
    });
    await page.goto("/");
    const stage = page.locator(".observatory-globe-stage");
    await expect(stage).toHaveAttribute("data-ready", "true");
    await expect(page.getByRole("region", { name: "Ranking econômico Top 10" })).toHaveCount(0);
    const canvas = await stage.locator("canvas").elementHandle();
    await page.getByRole("tab", { name: "Análise Mundial", exact: true }).click();
    await expect(page.getByRole("region", { name: "Ranking econômico Top 10" })).toBeVisible();
    await expect(stage).toHaveAttribute("data-rendering", "false");
    await expect(page.getByLabel("Indicador do ranking", { exact: true })).toBeEnabled();
    const rankingRequest = page.waitForRequest("**/snapshot?indicator=growth");
    await page.getByLabel("Indicador do ranking", { exact: true }).selectOption("growth");
    await rankingRequest;
    await page.getByLabel("Indicador do ranking", { exact: true }).selectOption("gdp");
    await page.getByRole("button", { name: "População", exact: true }).click();
    await expect(page.locator(".observatory-donut-segment").first()).toBeVisible();
    await expect(page.locator(".observatory-donut-total small")).toHaveText("2024");
    expect(snapshots.filter(id => id === "population")).toHaveLength(1);
    await page.locator(".observatory-donut-segment").first().focus();
    await expect(page.locator(".observatory-donut-segment").first()).toHaveAttribute("data-active", "true");
    await page.getByRole("tab", { name: "Observatório", exact: true }).click();
    await expect(stage).toHaveAttribute("data-rendering", "true");
    expect(await stage.locator("canvas").evaluate((node, original) => node === original, canvas)).toBe(true);
    expect(snapshots.filter(id => id === "gdp")).toHaveLength(1);
  });

});
