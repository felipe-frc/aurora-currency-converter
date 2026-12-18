import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { platformApi } from "@/services/platformApi";
import * as api from "@/services/platformApi";
import OverviewPage from "@/pages/OverviewPage";
import "./CountryPanel";
import "./WorldAnalysis";
import { brazil, countryPanel, geography, observation, snapshot, usa } from "@/test/observatoryFixtures";
vi.mock("./GlobeStage", async () => {
  const { useEffect } = await import("react");
  return { GlobeStage: ({ onReady, active }: { onReady?: () => void; active?: boolean }) => {
    useEffect(() => { onReady?.(); }, [onReady]);
    return <div data-testid="scene" data-active={active}>Globe</div>;
  } };
});
vi.mock("@/components/charts/FinancialSeriesChart", () => ({ FinancialSeriesChart: ({ title }: { title: string }) => <div>{title}</div> }));
vi.mock("@/components/widgets/TradingViewWidgets", () => ({ TradingViewTickerTape: () => <div>Ticker</div>, TradingViewAdvancedChart: ({ symbol }: { symbol: string }) => <div>{symbol}</div> }));
// jsdom has no pointer-capture/scroll implementation; Radix uses these native APIs.
const nativeMethods = new Map(["hasPointerCapture", "setPointerCapture", "releasePointerCapture", "scrollIntoView"].map(name => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]));
async function chooseCountry(user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement, iso: string) {
  await user.click(trigger);
  const search = screen.getByRole("combobox", { name: /Pesquisar país|Search country/ });
  await user.type(search, iso);
  await user.keyboard("{Enter}");
}
function mount(language: "pt-BR" | "en-US" = "pt-BR") {
  localStorage.clear();
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LanguageProvider defaultLanguage={language}><OverviewPage /></LanguageProvider></QueryClientProvider>);
}
describe("country observatory lifecycle", () => {
  beforeEach(() => {
    for (const name of nativeMethods.keys()) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: vi.fn(() => name === "hasPointerCapture" ? false : undefined) });
    vi.spyOn(api, "isPlatformBackendConfigured").mockReturnValue(true);
    vi.spyOn(platformApi, "getObservatoryGeography").mockResolvedValue(geography);
    vi.spyOn(platformApi, "getObservatorySnapshot").mockResolvedValue(snapshot);
    vi.spyOn(platformApi, "getObservatoryCountry").mockImplementation(async (iso, tab) => ({ ...countryPanel(iso === "USA" ? usa : brazil, tab), definitions: countryPanel().definitions.map(d => ({ ...d, tab })) }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const [name, descriptor] of nativeMethods) { if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor); else Reflect.deleteProperty(HTMLElement.prototype, name); }
  });
  it("keeps the scene and panel mounted through countries and tabs, supports keyboard tabs and closes smoothly", async () => {
    const user = userEvent.setup(); mount();
    const countries = await screen.findByLabelText("Explorar país ou território");
    await waitFor(() => expect(countries).toBeEnabled());
    const scene = await screen.findByTestId("scene");
    await chooseCountry(user, countries, "BRA");
    expect(await screen.findByText("PIB nominal · histórico anual")).toBeInTheDocument();
    const panel = screen.getByRole("complementary");
    expect(screen.getByText("Sem observação disponível para esta economia.")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Mercados" }));
    expect(await screen.findByText("BMFBOVESPA:IBOV")).toBeInTheDocument();
    expect(screen.getByText("USD/BRL · 5,6601")).toBeInTheDocument();
    expect(screen.getByText(/Sincronização antiga/)).toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(await screen.findByText(/Fluxos agregados por economia/)).toBeInTheDocument();
    await chooseCountry(user, countries, "USA");
    await screen.findByRole("complementary", { name: "Economia de Estados Unidos" });
    expect(screen.getByRole("complementary")).toBe(panel);
    expect(screen.getByRole("tab", { name: "Perfil do País" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("scene")).toBe(scene);
    await user.click(screen.getByRole("button", { name: "Fechar painel econômico" }));
    await waitFor(() => expect(screen.queryByRole("complementary")).not.toBeInTheDocument());
    expect(countries).toHaveFocus();
    await user.click(screen.getByLabelText("Indicador econômico"));
    await user.click(screen.getByRole("option", { name: "growth" }));
    await waitFor(() => expect(platformApi.getObservatorySnapshot).toHaveBeenLastCalledWith("growth", expect.any(AbortSignal)));
    for (const name of ["Pausar ou retomar rotação", "Aproximar globo", "Afastar globo", "Restaurar visão global", "Minha localização"]) await user.click(screen.getByRole("button", { name }));
  }, 15_000);
  it("aborts obsolete country requests and never displays their data under another country", async () => {
    let oldSignal: AbortSignal | undefined;
    let resolveOld: (value: ReturnType<typeof countryPanel>) => void = () => {};
    vi.mocked(platformApi.getObservatoryCountry).mockImplementation((iso, tab, signal) => {
      if (iso === "BRA") { oldSignal = signal; return new Promise(resolve => { resolveOld = resolve; }); }
      return Promise.resolve(countryPanel(usa, tab));
    });
    const user = userEvent.setup(); mount();
    const selector = await screen.findByLabelText("Explorar país ou território");
    await waitFor(() => expect(selector).toBeEnabled());
    await chooseCountry(user, selector, "BRA");
    await chooseCountry(user, selector, "USA");
    await screen.findByText("PIB nominal · histórico anual");
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => resolveOld(countryPanel(brazil)));
    expect(screen.getByRole("complementary")).toHaveAccessibleName("Economia de Estados Unidos");
  });
  it("shows source status, old observations and explicit unavailable states in English", async () => {
    const data = countryPanel(usa); data.gdpHistory = [];
    data.indicators.gdp = { ...observation, kind: "estimate", sourceStatus: "E", isStale: true, isLagged: true };
    vi.mocked(platformApi.getObservatoryCountry).mockResolvedValue(data);
    const user = userEvent.setup(); mount("en-US");
    const selector = await screen.findByLabelText("Explore a country or territory");
    await waitFor(() => expect(selector).toBeEnabled());
    await chooseCountry(user, selector, "USA");
    await screen.findByTitle("Older reference or synchronization");
    await user.click(screen.getByLabelText("Source and methodology: Nominal GDP"));
    expect(screen.getByText("Estimate; not a forecast.")).toBeInTheDocument();
    expect(screen.getByText("Source status: E")).toBeInTheDocument();
    expect(screen.queryByText("Nominal GDP · annual history")).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Markets" }));
    vi.mocked(platformApi.getObservatoryCountry).mockResolvedValue(countryPanel(usa, "markets"));
  });
  it("recovers geography and panel errors without fabricated values", async () => {
    vi.mocked(platformApi.getObservatoryGeography).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(platformApi.getObservatoryCountry).mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup(); mount();
    await screen.findByText("Geografia indisponível no momento.");
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    const selector = await screen.findByLabelText("Explorar país ou território");
    await waitFor(() => expect(selector).toBeEnabled());
    await chooseCountry(user, selector, "BRA");
    await screen.findByText("Dados do país temporariamente indisponíveis.");
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await screen.findByText("PIB nominal · histórico anual");
  });
  it("promotes a secondary value without inventing history and returns to the same GDP area", async () => {
    const user = userEvent.setup(); mount();
    const selector = await screen.findByLabelText("Explorar país ou território");
    await waitFor(() => expect(selector).toBeEnabled()); await chooseCountry(user, selector, "BRA");
    await screen.findByText("PIB nominal · histórico anual");
    await user.click(screen.getByRole("button", { name: "Exibir População" }));
    expect(screen.getByText("Histórico não disponibilizado nesta integração. Valor e referência preservados.")).toBeInTheDocument();
    expect(document.querySelectorAll(".observatory-metric-lead")).toHaveLength(1);
    expect(document.querySelector(".observatory-metric-lead")).toHaveTextContent("Indisponível");
    await user.click(screen.getByRole("button", { name: "Retornar ao PIB nominal" }));
    expect(await screen.findByText("PIB nominal · histórico anual")).toBeInTheDocument();
  });
  it("mounts only the active market graph and reuses the country-tab cache", async () => {
    const user = userEvent.setup(); mount();
    const selector = await screen.findByLabelText("Explorar país ou território");
    await waitFor(() => expect(selector).toBeEnabled()); await chooseCountry(user, selector, "BRA");
    await user.click(screen.getByRole("tab", { name: "Mercados" }));
    await screen.findByText("BMFBOVESPA:IBOV");
    await user.click(screen.getByRole("button", { name: "USD/BRL" }));
    expect(await screen.findByText("USD/BRL", { selector: ".observatory-market-chart div" })).toBeInTheDocument();
    expect(screen.queryByText("BMFBOVESPA:IBOV")).not.toBeInTheDocument();
    expect(screen.getByText(/Reais por USD/)).toBeInTheDocument();
    const calls = vi.mocked(platformApi.getObservatoryCountry).mock.calls.length;
    await user.click(screen.getByRole("tab", { name: "Visão Econômica" }));
    await screen.findByText("PIB nominal · histórico anual");
    await user.click(screen.getByRole("tab", { name: "Mercados" }));
    await screen.findByText("USD/BRL", { selector: ".observatory-market-chart div" });
    expect(vi.mocked(platformApi.getObservatoryCountry).mock.calls).toHaveLength(calls);
  });

  it("compares signed trade only for matching units, source and reference periods", async () => {
    let mismatched = false;
    vi.mocked(platformApi.getObservatoryCountry).mockImplementation(async (iso, tab) => {
      const data = countryPanel(iso === "USA" ? usa : brazil, tab);
      if (tab !== "flows") return data;
      data.definitions = ["exports", "imports", "tradeBalance"].map(id => ({ ...data.definitions[0], id, tab }));
      data.indicators = { exports: { ...observation, value: "200" }, imports: { ...observation, value: "-100", period: mismatched ? "2023" : "2024" }, tradeBalance: { ...observation, value: "317" } };
      return data;
    });
    const user = userEvent.setup(); mount();
    const selector = await screen.findByLabelText("Explorar país ou território");
    await waitFor(() => expect(selector).toBeEnabled()); await chooseCountry(user, selector, "BRA");
    await user.click(screen.getByRole("tab", { name: "Perfil do País" }));
    await screen.findByText(/Fluxos agregados por economia/);
    const bars = document.querySelectorAll<HTMLElement>(".observatory-trade-track i");
    expect(bars).toHaveLength(2); expect(bars[0].style.width).toBe("50%");
    expect(bars[1].style.width).toBe("25%"); expect(bars[1].style.left).toBe("25%");
    expect(bars[1]).toHaveAttribute("data-negative", "true");
    expect(document.querySelector(".observatory-metric-lead .observatory-metric-value")).toHaveAttribute("title", "317");
    expect(document.querySelector(".observatory-metric-lead")).toHaveAttribute("data-sign", "positive");
    expect(document.querySelectorAll("[data-trade=exports]")).toHaveLength(1);
    expect(document.querySelectorAll("[data-trade=imports]")).toHaveLength(1);
    mismatched = true; await chooseCountry(user, selector, "USA");
    await screen.findByText(/Comparação proporcional indisponível/);
    expect(document.querySelectorAll(".observatory-trade-track")).toHaveLength(0);
  });

  it("preserves positive, negative, zero and unavailable external-balance states", async () => {
    for (const [raw, sign] of [["42", "positive"], ["-42", "negative"], ["0", "zero"], [null, "unavailable"]] as const) {
      const data = countryPanel(brazil, "flows");
      data.definitions = ["tradeBalance", "currentAccount"].map(id => ({ ...data.definitions[0], id, tab: "flows" }));
      data.indicators = { tradeBalance: raw === null ? null : { ...observation, value: raw }, currentAccount: raw === null ? null : { ...observation, value: raw } };
      vi.mocked(platformApi.getObservatoryCountry).mockResolvedValue(data);
      const user = userEvent.setup(), rendered = mount();
      const selector = await screen.findByLabelText("Explorar país ou território");
      await waitFor(() => expect(selector).toBeEnabled()); await chooseCountry(user, selector, "BRA");
      await user.click(screen.getByRole("tab", { name: "Perfil do País" }));
      await waitFor(() => expect(document.querySelector("[data-indicator=tradeBalance]")).toHaveAttribute("data-sign", sign));
      expect(document.querySelector("[data-indicator=currentAccount]")).toHaveAttribute("data-sign", sign);
      const value = document.querySelector("[data-indicator=tradeBalance] .observatory-metric-value");
      if (raw === null) expect(value).toHaveTextContent("Indisponível");
      else expect(value).toHaveAttribute("title", raw);
      rendered.unmount();
    }
  });

  it("loads world analysis only on demand, reuses the snapshot cache and returns to the same globe", async () => {
    const user = userEvent.setup(); mount();
    await screen.findByLabelText("Explorar país ou território");
    await waitFor(() => expect(platformApi.getObservatorySnapshot).toHaveBeenCalledTimes(1));
    const scene = screen.getByTestId("scene");
    expect(screen.queryByRole("region", { name: "Ranking econômico Top 10" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Análise Mundial" }));
    await screen.findByRole("region", { name: "Ranking econômico Top 10" });
    expect(scene).toHaveAttribute("data-active", "false");
    expect(screen.getByLabelText("Indicador do ranking")).toBeEnabled();
    expect(platformApi.getObservatorySnapshot).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "População" }));
    await user.selectOptions(screen.getByLabelText("Indicador do ranking"), "growth");
    expect(screen.getByRole("button", { name: "População" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("tab", { name: "Observatório" }));
    expect(screen.getByTestId("scene")).toBe(scene);
    expect(scene).toHaveAttribute("data-active", "true");
    expect(screen.queryByRole("region", { name: "Ranking econômico Top 10" })).not.toBeInTheDocument();
  });

});
