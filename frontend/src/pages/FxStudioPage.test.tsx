import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { platformApi } from "@/services/platformApi";
import * as api from "@/services/platformApi";
import * as exchange from "@/services/exchangeService";
import FxStudioPage from "./FxStudioPage";
vi.mock("@/components/charts/FinancialSeriesChart", () => ({ FinancialSeriesChart: ({ title }: { title: string }) => <div data-testid="fx-chart">{title}</div> }));
function mount() { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LanguageProvider defaultLanguage="pt-BR"><FxStudioPage /></LanguageProvider></QueryClientProvider>); }
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(api, "isPlatformBackendConfigured").mockReturnValue(true);
  vi.spyOn(exchange, "isPlatformApiConfigured").mockReturnValue(true);
  vi.spyOn(exchange, "requestPlatformConversion").mockResolvedValue({ convertedAmount: 20, exactResult: "20.00", rate: .2, exactRate: "0.2", provider: "ECB/Frankfurter", quoteTimestamp: "2026-12-09T00:00:00Z", isStale: false });
  vi.spyOn(platformApi, "getAllHistoricalRates").mockImplementation(async (base, quote) => ({ base, quote, provider: "ECB/Frankfurter", granularity: "daily", page: 1, pageSize: 2, totalItems: 2, points: [{ referenceDate: "2026-12-08", rate: "0.1" }, { referenceDate: "2026-12-09", rate: "0.2" }] }));
  vi.spyOn(platformApi, "convertBatch").mockImplementation(async items => ({ items: items.map(item => ({ ...item, convertedAmount: "5.56", rate: "5.5626", minorUnits: 2, roundingPolicy: "BankersEven", quoteTimestamp: "2026-12-09T00:00:00Z", provider: "ECB/Frankfurter", isStale: false, resolutionMode: "Direct" })) }));
});
afterEach(() => vi.restoreAllMocks());

describe("integrated FX studio", () => {
  it("synchronizes pair and real period statistics while typing only recalculates cached quotes", async () => {
    const user = userEvent.setup(); mount();
    await waitFor(() => expect(screen.getByLabelText("Valor convertido")).toHaveTextContent("20,00"));
    await screen.findByTestId("fx-chart");
    const count = vi.mocked(exchange.requestPlatformConversion).mock.calls.length;
    const amount = screen.getByLabelText("Valor"); await user.clear(amount); await user.type(amount, "123.45");
    expect(screen.getByLabelText("Valor convertido")).toHaveTextContent("24,69");
    expect(exchange.requestPlatformConversion).toHaveBeenCalledTimes(count);
    expect(platformApi.getAllHistoricalRates).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("fx-chart")).toHaveTextContent("BRL/USD");
    expect(within(screen.getByRole("region", { name: "Panorama cambial" })).getByText("+100,00%")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Inverter moedas" }));
    await waitFor(() => expect(screen.getByTestId("fx-chart")).toHaveTextContent("USD/BRL"));
    expect(platformApi.getAllHistoricalRates).toHaveBeenLastCalledWith("USD", "BRL", expect.any(String), expect.any(String), expect.any(AbortSignal));
  });
  it("keeps converter and chart favorites independent, persistent and removable", async () => {
    const user = userEvent.setup(), view = mount();
    await user.click(screen.getByRole("button", { name: "Salvar par como favorito" }));
    await user.click(screen.getByRole("button", { name: "Favoritar histórico BRL/USD" }));
    expect(JSON.parse(localStorage.getItem("currency_favorites")!)).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("aurora_portal_favorites_v1")!)).toHaveLength(1);
    view.unmount(); mount();
    await user.click(screen.getByRole("button", { name: "Salvar par como favorito" }));
    expect(JSON.parse(localStorage.getItem("currency_favorites")!)).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("aurora_portal_favorites_v1")!)).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Favoritar histórico BRL/USD" }));
    expect(JSON.parse(localStorage.getItem("aurora_portal_favorites_v1")!)).toHaveLength(0);
  });
  it("makes one batch request for unit quotes and recalculates the basket locally", async () => {
    const user = userEvent.setup(); mount();
    expect(screen.getAllByText("Aguardando conversão").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: /Converter para Cesta/i }));
    await screen.findByText(/R\$\s*5\.562,60/);
    expect(platformApi.convertBatch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(platformApi.convertBatch).mock.calls[0][0].every(item => item.amount === "1")).toBe(true);
    await user.clear(screen.getByLabelText("Valor base")); await user.type(screen.getByLabelText("Valor base"), "2000");
    expect(screen.getByText(/R\$\s*11\.125,20/)).toBeInTheDocument();
    expect(platformApi.convertBatch).toHaveBeenCalledTimes(1);
  });
  it("excludes weekend forward-filled rows and duplicate dates from business-day observation count", async () => {
    vi.mocked(platformApi.getAllHistoricalRates).mockResolvedValueOnce({
      base: "BRL",
      quote: "USD",
      provider: "ECB/Frankfurter",
      granularity: "daily",
      page: 1,
      pageSize: 5,
      totalItems: 5,
      points: [
        { referenceDate: "2026-12-04", rate: "0.1800" }, // Friday
        { referenceDate: "2026-12-05", rate: "0.1800" }, // Saturday (weekend)
        { referenceDate: "2026-12-06", rate: "0.1800" }, // Sunday (weekend)
        { referenceDate: "2026-12-07", rate: "0.1900" }, // Monday
        { referenceDate: "2026-12-07", rate: "0.1950" }, // Duplicate Monday
      ],
    });
    mount();
    const panorama = screen.getByRole("region", { name: "Panorama cambial" });
    await waitFor(() => expect(panorama).toHaveTextContent("2 observações em dias úteis"));
    expect(within(panorama).getByText("Máx.")).toBeInTheDocument();
    expect(within(panorama).getByText("Mín.")).toBeInTheDocument();
  });
  it("differentiates basket error state from awaiting and unavailable states", async () => {
    const user = userEvent.setup();
    vi.mocked(platformApi.convertBatch).mockRejectedValueOnce(new Error("network"));
    mount();
    await user.click(screen.getByRole("button", { name: /Converter para Cesta/i }));
    await screen.findByText("Referências da cesta indisponíveis.");
    expect(screen.getAllByText("Erro ao consultar").length).toBeGreaterThan(0);
  });
  it("automatically converts using the public fallback when VITE_PLATFORM_API_URL is empty", async () => {
    vi.mocked(api.isPlatformBackendConfigured).mockReturnValue(false);
    vi.mocked(exchange.isPlatformApiConfigured).mockReturnValue(false);
    const fetchSpy = vi.spyOn(exchange, "fetchExchangeRate").mockResolvedValue(0.25);

    mount();
    await waitFor(() => expect(screen.getByLabelText("Valor convertido")).toHaveTextContent("25,00"));
    expect(fetchSpy).toHaveBeenCalledWith("BRL", "USD", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(exchange.requestPlatformConversion).not.toHaveBeenCalled();
  });
});
