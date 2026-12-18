import { expect, test } from "@playwright/test";
const units: Record<string, number> = { USD: 1, BRL: 5, EUR: .9, GBP: .75, JPY: 150, CHF: .85, CAD: 1.4, ARS: 1000, AUD: 1.5, CNY: 7 };
const referenceDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
test.describe("Integrated FX studio", () => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Uses the existing configured local build.");
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/convert", async route => {
      const request = route.request().postDataJSON(), rate = units[request.to] / units[request.from];
      await route.fulfill({ json: { ...request, rate: String(rate), convertedAmount: (Number(request.amount) * rate).toFixed(request.to === "JPY" ? 0 : 2), quoteTimestamp: referenceDate + "T00:00:00Z", provider: "ECB/Frankfurter", isStale: false, roundingPolicy: "BankersEven" } });
    });
    await page.route("**/api/v1/rates/history?*", route => {
      const url = new URL(route.request().url()), base = url.searchParams.get("base")!, quote = url.searchParams.get("quote")!, rate = units[quote] / units[base];
      const points = Array.from({ length: 20 }, (_, index) => ({ referenceDate: new Date(Date.now() - (20 - index) * 86400000).toISOString().slice(0, 10), rate: String(rate * (.95 + index / 380)) }));
      return route.fulfill({ json: { base, quote, provider: "ECB/Frankfurter", granularity: "daily", page: 1, pageSize: points.length, totalItems: points.length, points } });
    });
    await page.route("**/api/v1/convert/batch", route => {
      const { items } = route.request().postDataJSON();
      return route.fulfill({ json: { items: items.map((item: { from: string; to: string; amount: string }) => ({ ...item, rate: String(units[item.to] / units[item.from]), convertedAmount: String(Number(item.amount) * units[item.to] / units[item.from]), minorUnits: item.to === "JPY" ? 0 : 2, roundingPolicy: "BankersEven", quoteTimestamp: referenceDate + "T00:00:00Z", provider: "ECB/Frankfurter", isStale: false, resolutionMode: "Direct" })) } });
    });
  });
  test("keeps one pair, exact cached calculations, inverse conversion and the mounted chart", async ({ page }) => {
    const requests: string[] = [];page.on("request", request => { if (/\/api\/v1\/(convert|rates)/.test(request.url())) requests.push(request.url()); });
    await page.goto("/fx");
    await expect(page.getByLabel("Valor convertido")).toContainText("20,00");
    const canvas = page.locator(".fx-history canvas").first();await expect(canvas).toBeVisible();const handle = await canvas.elementHandle(), count = requests.length;
    await page.locator("#amount").fill("123.45");await expect(page.getByLabel("Valor convertido")).toContainText("24,69");expect(requests.length).toBe(count);
    expect(await canvas.evaluate((node, original) => node === original, handle)).toBe(true);
    await page.getByRole("button", { name: "Inverter moedas", exact: true }).click();
    await expect(page.getByLabel("Valor convertido")).toContainText("617,25");
    await expect(page.locator(".fx-history .financial-chart-plot")).toHaveAttribute("aria-label", "USD/BRL");
    await expect(page.locator(".fx-panorama-pair")).toContainText("USD");
    for (const days of [30, 365, 90]) { await page.getByRole("button", { name: `${days}D`, exact: true }).click();await expect(page.getByRole("button", { name: `${days}D`, exact: true })).toHaveAttribute("aria-pressed", "true"); }
    const download = page.waitForEvent("download");await page.getByRole("button", { name: /CSV/ }).click();expect((await download).suggestedFilename()).toContain("USD-BRL");
  });
  test("searches countries, uses local original flags, persists independent favorites and batches the basket", async ({ page }) => {
    const batches: { items: { amount: string }[] }[] = [];page.on("request", request => { if (request.url().endsWith("/convert/batch")) batches.push(request.postDataJSON()); });
    await page.goto("/fx");await expect(page.getByLabel("Valor convertido")).toContainText("20,00");
    await page.getByRole("button", { name: "Salvar par como favorito", exact: true }).click();await page.getByRole("button", { name: "Favoritar histórico BRL/USD", exact: true }).click();
    await page.reload();await expect(page.getByRole("button", { name: "Salvar par como favorito", exact: true })).toHaveAttribute("aria-pressed", "true");await expect(page.getByRole("button", { name: "Favoritar histórico BRL/USD", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Salvar par como favorito", exact: true }).click();await expect(page.getByRole("button", { name: "Favoritar histórico BRL/USD", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("combobox", { name: "De", exact: true }).click();const search = page.getByRole("textbox", { name: "De: pesquisar moeda ou país" });await search.fill("Estados Unidos");await search.press("Enter");
    await page.getByRole("combobox", { name: "Para", exact: true }).click();const target = page.getByRole("textbox", { name: "Para: pesquisar moeda ou país" });await target.fill("Euro");await target.press("Enter");
    await expect(page.getByLabel("Valor convertido")).toContainText("90,00");await expect(page.locator(".fx-history .financial-chart-plot")).toHaveAttribute("aria-label", "USD/EUR");
    await page.getByRole("button", { name: "Converter para Cesta", exact: true }).click();await expect(page.locator(".fx-basket-card").first()).toContainText("5.000,00");
    expect(batches).toHaveLength(1);expect(batches[0].items.every(item => item.amount === "1")).toBe(true);
    await page.getByLabel("Valor base", { exact: true }).fill("2000");await expect(page.locator(".fx-basket-card").first()).toContainText("10.000,00");expect(batches).toHaveLength(1);
    await page.getByText("Personalizar moedas", { exact: true }).click();await page.getByRole("checkbox", { name: /CNY/ }).check();await expect.poll(() => batches.length).toBe(2);
    const flags = page.locator(".fx-currency-identity img");expect(await flags.count()).toBeGreaterThan(6);
    expect(await flags.evaluateAll(images => images.every(image => new URL((image as HTMLImageElement).src).origin === location.origin))).toBe(true);
  });
  test("shows explicit unavailable states without fictional rates or history", async ({ page }) => {
    await page.route("**/api/v1/convert", route => route.fulfill({ status: 503, json: { errorCode: "unavailable" } }));
    await page.route("**/api/v1/rates/history?*", route => route.fulfill({ json: { base: "BRL", quote: "USD", provider: "ECB/Frankfurter", granularity: "daily", page: 1, pageSize: 0, totalItems: 0, points: [] } }));
    await page.goto("/fx");await expect(page.getByRole("alert")).toBeVisible();await expect(page.getByLabel("Valor convertido")).toHaveText("—");await expect(page.getByText("Sem observações reais para este par e período.")).toBeVisible();await expect(page.locator(".fx-panorama-rate > strong")).toHaveText("—");
  });
});
