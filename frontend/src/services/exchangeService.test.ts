import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ExchangeRateError,
  fetchExchangeRate,
  getExchangeRateErrorCode,
  isPlatformApiConfigured,
  requestPlatformConversion,
} from "@/services/exchangeService";

describe("fetchExchangeRate", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("deve retornar a taxa de câmbio quando a API responder com sucesso", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        rates: {
          USD: 0.2,
        },
      }),
    });

    vi.stubGlobal("fetch", fetchMock);

    const rate = await fetchExchangeRate("BRL", "USD");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.exchangerate-api.com/v4/latest/BRL",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      })
    );
    expect(rate).toBe(0.2);
  });

  it("deve rejeitar códigos de moeda malformados antes da chamada HTTP", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchExchangeRate("../BRL", "USD")).rejects.toMatchObject({
      code: "currency_not_found",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deve lançar erro quando a moeda base não for encontrada", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      })
    );

    await expect(fetchExchangeRate("XXX", "USD")).rejects.toMatchObject({
      code: "currency_not_found",
    });
  });

  it("deve lançar erro quando a API limitar requisições", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
      })
    );

    await expect(fetchExchangeRate("BRL", "USD")).rejects.toMatchObject({
      code: "rate_limit",
    });
  });

  it("deve lançar erro quando a moeda de destino não existir na resposta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          rates: {
            EUR: 0.18,
          },
        }),
      })
    );

    await expect(fetchExchangeRate("BRL", "USD")).rejects.toMatchObject({
      code: "unsupported_currency",
    });
  });

  it("deve lançar erro quando a taxa de câmbio for zero, NaN ou infinita", async () => {
    for (const invalidRate of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            rates: {
              USD: invalidRate,
            },
          }),
        })
      );

      await expect(fetchExchangeRate("BRL", "USD")).rejects.toMatchObject({
        code: "invalid_rate",
      });
    }
  });

  it("deve lançar erro quando a resposta JSON for inválida", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new Error("invalid JSON");
        },
      })
    );

    await expect(fetchExchangeRate("BRL", "USD")).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("deve lançar erro de timeout quando a API demorar demais", async () => {
    vi.useFakeTimers();

    vi.stubGlobal(
      "fetch",
      vi.fn((_input, init) => {
        const { signal } = init as { signal: AbortSignal };

        return new Promise((_, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new Error("aborted by timeout")),
            { once: true }
          );
        });
      })
    );

    const requestPromise = fetchExchangeRate("BRL", "USD", {
      timeoutInMs: 50,
    });
    const expectation = expect(requestPromise).rejects.toMatchObject({
      code: "timeout",
    });

    await vi.advanceTimersByTimeAsync(50);

    await expectation;
  });

  it("deve lançar erro de rede quando o fetch falhar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    await expect(fetchExchangeRate("BRL", "USD")).rejects.toMatchObject({
      code: "network_error",
    });
  });

  it("deve permitir recuperar o código de erro da integração", () => {
    const error = new ExchangeRateError("timeout", "Timed out");

    expect(getExchangeRateErrorCode(error)).toBe("timeout");
    expect(getExchangeRateErrorCode(new Error("generic"))).toBeNull();
    expect(isPlatformApiConfigured("")).toBe(false);
    expect(isPlatformApiConfigured("https://api.aurora-fx.example")).toBe(true);
  });
});

describe("requestPlatformConversion", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("deve consultar POST /api/v1/convert preservando decimais em string e proveniência", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        from: "BRL",
        to: "USD",
        amount: "100",
        convertedAmount: "18.54",
        rate: "0.185400",
        quoteTimestamp: "2026-12-01T16:00:00Z",
        provider: "ECB/Frankfurter",
        isStale: false,
      }),
    });

    vi.stubGlobal("fetch", fetchMock);

    const quote = await requestPlatformConversion(100, "BRL", "USD", {
      platformApiUrl: "http://localhost:8080",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/v1/convert",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ from: "BRL", to: "USD", amount: "100" }),
      })
    );
    expect(quote).toEqual({
      exactResult: "18.54",
      exactRate: "0.185400",
      roundingPolicy: "BankersEven",
      convertedAmount: 18.54,
      rate: 0.1854,
      quoteTimestamp: "2026-12-01T16:00:00Z",
      provider: "ECB/Frankfurter",
      isStale: false,
    });
  });

  it("deve rejeitar protocolos inseguros para URL da API", async () => {
    await expect(
      requestPlatformConversion(100, "BRL", "USD", {
        platformApiUrl: "http://untrusted-remote.example.com",
      })
    ).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("deve mapear erros HTTP 422 e 429 da API da plataforma", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
      })
    );

    await expect(
      requestPlatformConversion(100, "BRL", "USD", {
        platformApiUrl: "https://api.aurora-fx.example",
      })
    ).rejects.toMatchObject({
      code: "unsupported_currency",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
      })
    );

    await expect(
      requestPlatformConversion(100, "BRL", "USD", {
        platformApiUrl: "https://api.aurora-fx.example",
      })
    ).rejects.toMatchObject({
      code: "rate_limit",
    });
  });
});
