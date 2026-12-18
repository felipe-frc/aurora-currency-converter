import { HistoryList } from "@/components/currency/HistoryList";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import Home from "@/pages/Home";
import { useLanguage } from "@/contexts/useLanguage";
import { useCurrencyConverter } from "@/hooks/useCurrencyConverter";
import type { Language } from "@/i18n/translations";

function Converter() { const converter = useCurrencyConverter({ autoQuote: true }); const { language } = useLanguage(); return <><Home converter={converter} />{!!converter.history.length && <details><summary>{language === "en-US" ? "Recent conversions" : "Conversões recentes"}</summary><HistoryList history={converter.history} maxHistoryLength={converter.maxHistoryLength} onClearHistory={converter.clearHistory} /></details>}</>; }

function renderHome(language: Language = "pt-BR") {
  return render(
    <LanguageProvider defaultLanguage={language}>
      <Converter />
    </LanguageProvider>
  );
}

describe("Home", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ rates: { USD: .2 } }) }));
  });

  it("deve renderizar a tela principal do conversor", () => {
    renderHome();

    expect(screen.getByRole("heading", { name: "Conversor de moedas" })).toBeInTheDocument();
    expect(screen.queryByText("Conversor de Moedas Premium")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Valor")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^converter$/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /salvar par como favorito/i })
    ).toBeInTheDocument();
  });

  it("deve converter moedas usando a taxa retornada pela API", async () => {
    const user = userEvent.setup();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        rates: {
          USD: 0.2,
        },
      }),
    });

    vi.stubGlobal("fetch", fetchMock);

    renderHome();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.exchangerate-api.com/v4/latest/BRL",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      })
    );
    await user.clear(screen.getByLabelText("Valor"));
    await user.type(screen.getByLabelText("Valor"), "250");
    await user.click(await screen.findByText("Conversões recentes", {}, { timeout: 2000 }));
    expect(await screen.findByText("Histórico (1/50)")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Valor convertido")
    ).toBeInTheDocument();
  });

  it("deve salvar o par de moedas atual como favorito", async () => {
    const user = userEvent.setup();

    renderHome();

    await user.click(
      screen.getByRole("button", { name: /salvar par como favorito/i })
    );

    expect(await screen.findByText("Favoritos (1/20)")).toBeInTheDocument();
    expect(screen.getAllByText("BRL").length).toBeGreaterThan(0);
    expect(screen.getAllByText("USD").length).toBeGreaterThan(0);
  });

  it("deve carregar o histórico salvo no localStorage", async () => {
    const savedHistory = [
      {
        from: "BRL",
        to: "USD",
        amount: 100,
        result: 20,
        rate: 0.2,
        timestamp: "2026-05-21T12:00:00.000Z",
      },
    ];

    localStorage.setItem("currency_history", JSON.stringify(savedHistory));

    renderHome();

    await userEvent.setup().click(screen.getByText("Conversões recentes"));
    expect(await screen.findByText("Histórico (1/50)")).toBeInTheDocument();
    expect(screen.getByText(/Taxa: 1 BRL = 0,2000 USD/)).toBeInTheDocument();
    expect(
      document.querySelectorAll(".fx-currency-identity img").length
    ).toBeGreaterThan(0);
    expect(
      document.querySelectorAll(".fx-currency-identity img").length
    ).toBeGreaterThan(0);
  });

  it("não deve chamar a API quando o valor informado for inválido", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();

    vi.stubGlobal("fetch", fetchMock);

    renderHome();

    const amountInput = screen.getByLabelText("Valor");

    await user.clear(amountInput);
    await user.type(amountInput, "0");
    expect(screen.getByLabelText("Valor convertido")).toHaveTextContent("—");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/Taxa de câmbio:/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Histórico (1/50)")).not.toBeInTheDocument();
  });

  it("não deve exibir resultado nem histórico quando a API retornar erro", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    });

    vi.stubGlobal("fetch", fetchMock);

    renderHome();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.exchangerate-api.com/v4/latest/BRL",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      })
    );

    await waitFor(() => {
      expect(screen.queryByText(/Taxa de câmbio:/i)).not.toBeInTheDocument();
      expect(screen.queryByText("Histórico (1/50)")).not.toBeInTheDocument();
    });
  });

  it("deve renderizar textos e formatação em inglês quando o idioma for en-US", async () => {
    const user = userEvent.setup();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        rates: {
          USD: 0.2,
        },
      }),
    });

    vi.stubGlobal("fetch", fetchMock);

    renderHome("en-US");

    expect(screen.getByRole("heading", { name: "Currency converter" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /save pair as favorite/i })
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Amount"));
    await user.type(screen.getByLabelText("Amount"), "100");

    await user.click(await screen.findByText("Recent conversions", {}, { timeout: 2000 }));
    expect(await screen.findByText("History (1/50)")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Converted amount")
    ).toBeInTheDocument();
    expect(document.querySelectorAll(".fx-currency-identity img").length).toBeGreaterThan(0);
    expect(screen.getAllByText("$20.00")[0]).toBeInTheDocument();
  });
});
