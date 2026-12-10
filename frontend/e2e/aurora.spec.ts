import { expect, test } from "@playwright/test";

test.describe("Aurora Currency Converter", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/fx");
  });

  test("carrega a aplicação corretamente", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Aurora" })).toBeVisible();

    await expect(page.locator("#amount")).toBeVisible();

    await expect(
      page.getByRole("button", { name: /converter/i }),
    ).toBeVisible();
  });

  test("permite preencher o valor da conversão", async ({ page }) => {
    const amountInput = page.locator("#amount");

    await amountInput.fill("100");

    await expect(amountInput).toHaveValue("100");
  });

  test("permite trocar o tema da aplicação", async ({ page }) => {
    const html = page.locator("html");

    const initialClass = await html.getAttribute("class");

    const themeButton = page.locator(
      'button[aria-label*="tema" i], button[aria-label*="theme" i]',
    );

    await themeButton.click();

    const updatedClass = await html.getAttribute("class");

    expect(updatedClass).not.toBe(initialClass);
  });

  test("permite trocar o idioma da aplicação", async ({ page }) => {
    const html = page.locator("html");

    const initialLanguage = await html.getAttribute("lang");

    const languageButton = page.locator(
      'button[aria-label*="idioma" i], button[aria-label*="language" i]',
    );

    await languageButton.click();

    const updatedLanguage = await html.getAttribute("lang");

    expect(updatedLanguage).not.toBe(initialLanguage);
  });

  test("realiza conversão com resposta mockada da API", async ({ page }) => {
    await page.route("**/latest/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          base: "BRL",
          rates: {
            USD: 0.2,
          },
        }),
      });
    });

    const amountInput = page.locator("#amount");

    await amountInput.fill("100");

    await page.getByRole("button", { name: /converter/i }).click();

    await expect(page.getByText("US$ 20,00", { exact: true })).toBeVisible();
  });

  test("navega entre os módulos do portal financeiro sem erros", async ({ page }) => {
    await page.getByRole("link", { name: /Economia|Economics/i }).click();
    await expect(page).toHaveURL(/\/economics$/);

    await page.getByRole("link", { name: /Commodities/i }).click();
    await expect(page).toHaveURL(/\/commodities$/);

    await page.getByRole("link", { name: /Calendário|Calendar/i }).click();
    await expect(page).toHaveURL(/\/calendar$/);

    await page.getByRole("link", { name: /Calculadoras|Calculators/i }).click();
    await expect(page).toHaveURL(/\/calculators$/);

    await page.getByRole("link", { name: /Favoritos|Favorites/i }).click();
    await expect(page).toHaveURL(/\/favorites$/);

    await page.getByRole("link", { name: /^Fontes$|^Sources$/i }).click();
    await expect(page).toHaveURL(/\/sources$/);
  });
  test("preserva a composição editorial, os utilitários e a navegação horizontal em todos os tamanhos", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Observatório financeiro global", exact: true })).toBeVisible();
    await expect(page.locator(".portal-footer")).toHaveCount(0);
    await expect(page.locator(".portal-nav-items a")).toHaveCount(10);
    await expect(page.getByRole("searchbox")).toHaveAttribute("placeholder", "Buscar ativo, moeda ou indicador");
    for (const width of [1254, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const search = await page.getByRole("searchbox").boundingBox();
      const utilities = await page.locator(".portal-utilities").boundingBox();
      expect(search && utilities).toBeTruthy();
      expect(search!.y + search!.height <= utilities!.y || utilities!.y + utilities!.height <= search!.y || search!.x + search!.width <= utilities!.x).toBe(true);
    }
  });

});
