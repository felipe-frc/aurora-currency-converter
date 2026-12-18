import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { useCurrencyConverter } from "@/hooks/useCurrencyConverter";

const {
  fetchExchangeRate,
  getExchangeRateErrorCode,
  isPlatformApiConfigured,
  requestPlatformConversion,
  toast,
} = vi.hoisted(() => {
  return {
    toast: {
      error: vi.fn(),
      info: vi.fn(),
      success: vi.fn(),
    },
    fetchExchangeRate: vi.fn(),
    isPlatformApiConfigured: vi.fn(() => false),
    requestPlatformConversion: vi.fn(),
    getExchangeRateErrorCode: vi.fn((error: { code?: string } | unknown) => {
      return typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: string }).code ?? null
        : null;
    }),
  };
});

vi.mock("sonner", () => ({
  toast,
}));

vi.mock("@/services/exchangeService", () => ({
  fetchExchangeRate,
  getExchangeRateErrorCode,
  isPlatformApiConfigured,
  requestPlatformConversion,
}));

function wrapper({ children }: { children: React.ReactNode }) {
  return <LanguageProvider defaultLanguage="pt-BR">{children}</LanguageProvider>;
}

describe("useCurrencyConverter", () => {
  beforeEach(() => {
    localStorage.clear();
    fetchExchangeRate.mockReset();
    isPlatformApiConfigured.mockReset();
    isPlatformApiConfigured.mockReturnValue(false);
    requestPlatformConversion.mockReset();
    getExchangeRateErrorCode.mockClear();
    toast.error.mockReset();
    toast.info.mockReset();
    toast.success.mockReset();
  });

  it("deve converter com sucesso e salvar o histórico", async () => {
    fetchExchangeRate.mockResolvedValue(0.2);

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });

    expect(fetchExchangeRate).toHaveBeenCalledWith(
      "BRL",
      "USD",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      })
    );
    expect(result.current.result?.rate).toBe(0.2);
    expect(result.current.history).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith("Conversão realizada com sucesso!");
  });

  it("deve usar a API autoritativa da plataforma quando configurada", async () => {
    isPlatformApiConfigured.mockReturnValue(true);
    requestPlatformConversion.mockResolvedValue({
      convertedAmount: 18.54,
      rate: 0.1854,
      quoteTimestamp: "2026-12-01T16:00:00Z",
      provider: "ECB/Frankfurter",
      isStale: false,
    });

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });

    expect(requestPlatformConversion).toHaveBeenCalledWith(
      100,
      "BRL",
      "USD",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(fetchExchangeRate).not.toHaveBeenCalled();
    expect(result.current.result).toMatchObject({
      amount: 100,
      result: 18.54,
      rate: 0.1854,
      quoteTimestamp: "2026-12-01T16:00:00Z",
      provider: "ECB/Frankfurter",
      isStale: false,
    });
  });

  it("deve converter sem chamar a API quando as moedas forem iguais", async () => {
    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    act(() => {
      result.current.setToCurrency("BRL");
    });

    await act(async () => {
      await result.current.convertCurrency();
    });

    expect(fetchExchangeRate).not.toHaveBeenCalled();
    expect(result.current.result?.rate).toBe(1);
    expect(result.current.history).toHaveLength(1);
  });

  it("deve limpar o resultado desatualizado ao trocar moeda ou valor", async () => {
    fetchExchangeRate.mockResolvedValue(0.2);

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });
    expect(result.current.result).not.toBeNull();

    act(() => {
      result.current.setFromCurrency("EUR");
    });
    expect(result.current.result).toBeNull();
  });

  it("deve validar valores zero, infinitos ou acima do limite máximo", async () => {
    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    for (const invalidInput of ["0", "-50", "Infinity", "1e20", "   "]) {
      act(() => {
        result.current.setAmount(invalidInput);
      });

      await act(async () => {
        await result.current.convertCurrency();
      });
    }

    expect(fetchExchangeRate).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(5);
  });

  it("deve gerenciar favoritos, remoção e limpeza", () => {
    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    act(() => {
      result.current.addToFavorites();
    });

    expect(result.current.favorites).toEqual([{ from: "BRL", to: "USD" }]);
    expect(toast.success).toHaveBeenCalledWith("Adicionado aos favoritos!");

    act(() => {
      result.current.addToFavorites();
    });

    expect(toast.info).toHaveBeenCalledWith("Este par já está nos favoritos");

    act(() => {
      result.current.removeFavorite("BRL", "USD");
    });

    expect(result.current.favorites).toEqual([]);

    act(() => {
      result.current.addToFavorites();
      result.current.clearFavorites();
    });

    expect(result.current.favorites).toEqual([]);
  });

  it("deve limpar o histórico e cancelar resultado anterior", async () => {
    fetchExchangeRate.mockResolvedValue(0.2);

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });

    act(() => {
      result.current.clearHistory();
    });

    expect(result.current.history).toEqual([]);
    expect(result.current.result).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("Histórico limpo");
  });

  it("deve exibir mensagem localizada quando a API falhar por timeout", async () => {
    fetchExchangeRate.mockRejectedValue({ code: "timeout" });

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });

    expect(toast.error).toHaveBeenCalledWith(
      "Erro: A consulta de câmbio demorou demais para responder."
    );
  });

  it("deve impedir adicionar favoritos além do limite máximo", () => {
    const prefilledFavorites = Array.from({ length: 20 }, (_, index) => ({
      from: `C${String(index).padStart(2, "0")}`,
      to: "USD",
    }));
    localStorage.setItem(
      "currency_favorites",
      JSON.stringify(prefilledFavorites)
    );

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    act(() => {
      result.current.addToFavorites();
    });

    expect(result.current.favorites).toHaveLength(20);
    expect(toast.error).toHaveBeenCalledWith(
      "Máximo de favoritos atingido: 20"
    );
  });

  it("deve aplicar favorito selecionando as moedas e limpando o resultado anterior", async () => {
    fetchExchangeRate.mockResolvedValue(0.2);

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });

    expect(result.current.result).not.toBeNull();

    act(() => {
      result.current.applyFavorite({ from: "EUR", to: "JPY" });
    });

    expect(result.current.fromCurrency).toBe("EUR");
    expect(result.current.toCurrency).toBe("JPY");
    expect(result.current.result).toBeNull();
  });

  it("deve inverter as moedas e limpar o resultado anterior", async () => {
    fetchExchangeRate.mockResolvedValue(0.2);

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });

    act(() => {
      result.current.swapCurrencies();
    });

    expect(result.current.fromCurrency).toBe("USD");
    expect(result.current.toCurrency).toBe("BRL");
    expect(result.current.result).toBeNull();
  });

  it("não deve exibir erro quando a requisição for abortada", async () => {
    fetchExchangeRate.mockRejectedValue({ code: "aborted" });

    const { result } = renderHook(() => useCurrencyConverter(), { wrapper });

    await act(async () => {
      await result.current.convertCurrency();
    });

    expect(toast.error).not.toHaveBeenCalled();
  });
  it("updates the latest amount when an automatic quote finishes without requests per keystroke", async () => {
    isPlatformApiConfigured.mockReturnValue(true);
    let resolveQuote: (value: { convertedAmount: number; rate: number; exactRate: string; exactResult: string; quoteTimestamp: string; provider: string; isStale: boolean }) => void = () => {};
    requestPlatformConversion.mockImplementation(() => new Promise(resolve => { resolveQuote = resolve; }));
    const { result } = renderHook(() => useCurrencyConverter({ autoQuote: true }), { wrapper });
    await waitFor(() => expect(requestPlatformConversion).toHaveBeenCalledTimes(1));
    act(() => result.current.setAmount("250"));
    await act(async () => resolveQuote({ convertedAmount: 20, rate: .2, exactRate: "0.2", exactResult: "20.00", quoteTimestamp: "2026-12-09T00:00:00Z", provider: "ECB/Frankfurter", isStale: false }));
    expect(result.current.result?.exactResult).toBe("50.00");
    expect(result.current.history).toHaveLength(0);
    expect(requestPlatformConversion).toHaveBeenCalledTimes(1);
  });

});
