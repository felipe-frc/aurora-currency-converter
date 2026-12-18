import type {
  PlatformConversionRequest,
  PlatformConversionResponse,
} from "@/types/currency";

const DEFAULT_API_URL = "https://api.exchangerate-api.com/v4/latest";
const DEFAULT_TIMEOUT_IN_MS = 10_000;
const TIMEOUT_REASON = "exchange-request-timeout";
const MAX_EXCHANGE_RATE = 1_000_000_000;
const CURRENCY_CODE_PATTERN = /^[A-Z0-9]{3}$/;

const API_URL = (import.meta.env.VITE_EXCHANGE_API_URL || DEFAULT_API_URL).replace(
  /\/$/,
  ""
);

const PLATFORM_API_URL = (import.meta.env.VITE_PLATFORM_API_URL || "")
  .trim()
  .replace(/\/$/, "");

type ExchangeRateApiResponse = {
  rates?: Record<string, number>;
  date?: string;
  time_last_updated?: number;
};

export type ExchangeRateErrorCode =
  | "aborted"
  | "currency_not_found"
  | "invalid_rate"
  | "invalid_response"
  | "network_error"
  | "rate_limit"
  | "timeout"
  | "unexpected_http_status"
  | "unsupported_currency";

export class ExchangeRateError extends Error {
  constructor(
    readonly code: ExchangeRateErrorCode,
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = "ExchangeRateError";
  }
}

export type FetchExchangeRateOptions = {
  signal?: AbortSignal;
  timeoutInMs?: number;
  platformApiUrl?: string;
};

export type AuthoritativeConversionQuote = {
  exactResult?: string;
  exactRate?: string;
  roundingPolicy?: string;
  convertedAmount: number;
  rate: number;
  quoteTimestamp: string;
  provider: string;
  isStale: boolean;
};

const validateSafeApiUrl = (rawUrl: string): string => {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ExchangeRateError("invalid_response", "Invalid API base URL");
  }

  const isHttps = parsed.protocol === "https:";
  const isLocalHttp =
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");

  if (!isHttps && !isLocalHttp) {
    throw new ExchangeRateError(
      "invalid_response",
      "Unsupported or insecure API URL protocol"
    );
  }

  return rawUrl.replace(/\/$/, "");
};

const validateCurrencyCode = (
  code: string,
  errorCode: "currency_not_found" | "unsupported_currency"
) => {
  if (!CURRENCY_CODE_PATTERN.test(code)) {
    throw new ExchangeRateError(errorCode, `Invalid currency code: ${code}`);
  }
};

const buildExchangeUrl = (currencyCode: string) => {
  const safeBaseUrl = validateSafeApiUrl(API_URL);
  return `${safeBaseUrl}/${encodeURIComponent(currencyCode)}`;
};

const createAbortError = (reason: unknown) => {
  return reason === TIMEOUT_REASON
    ? new ExchangeRateError("timeout", "Exchange rate request timed out")
    : new ExchangeRateError("aborted", "Exchange rate request was aborted");
};

const parseDecimalValue = (raw: string | number): number => {
  if (typeof raw === "number") {
    return raw;
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    return Number(raw);
  }
  return Number.NaN;
};

export const getExchangeRateErrorCode = (error: unknown) => {
  return error instanceof ExchangeRateError ? error.code : null;
};

export const isPlatformApiConfigured = (overrideUrl?: string): boolean => {
  return Boolean((overrideUrl ?? PLATFORM_API_URL).trim());
};

const executeWithSignalAndTimeout = async <T>(
  options: FetchExchangeRateOptions,
  operation: (signal: AbortSignal) => Promise<T>
): Promise<T> => {
  const controller = new AbortController();
  const timeoutInMs = options.timeoutInMs ?? DEFAULT_TIMEOUT_IN_MS;

  const abortFromExternalSignal = () => {
    controller.abort(options.signal?.reason);
  };

  if (options.signal?.aborted) {
    throw createAbortError(options.signal.reason);
  }

  options.signal?.addEventListener("abort", abortFromExternalSignal, {
    once: true,
  });

  const timeoutId = window.setTimeout(() => {
    controller.abort(TIMEOUT_REASON);
  }, timeoutInMs);

  try {
    return await operation(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) {
      throw createAbortError(controller.signal.reason);
    }

    if (error instanceof ExchangeRateError) {
      throw error;
    }

    if (error instanceof TypeError) {
      throw new ExchangeRateError(
        "network_error",
        "Exchange API could not be reached"
      );
    }

    throw new ExchangeRateError(
      "unexpected_http_status",
      "Unexpected exchange service error"
    );
  } finally {
    window.clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", abortFromExternalSignal);
  }
};

export const fetchExchangeRate = async (
  fromCurrency: string,
  toCurrency: string,
  options: FetchExchangeRateOptions = {}
) => {
  validateCurrencyCode(fromCurrency, "currency_not_found");
  validateCurrencyCode(toCurrency, "unsupported_currency");

  return executeWithSignalAndTimeout(options, async (signal) => {
    const response = await fetch(buildExchangeUrl(fromCurrency), { signal });

    if (!response.ok) {
      if (response.status === 404) {
        throw new ExchangeRateError(
          "currency_not_found",
          "Base currency was not found",
          response.status
        );
      }

      if (response.status === 429) {
        throw new ExchangeRateError(
          "rate_limit",
          "Exchange API rate limit exceeded",
          response.status
        );
      }

      throw new ExchangeRateError(
        "unexpected_http_status",
        `Unexpected HTTP status: ${response.status}`,
        response.status
      );
    }

    let data: ExchangeRateApiResponse;

    try {
      data = await response.json();
    } catch {
      throw new ExchangeRateError(
        "invalid_response",
        "Exchange API returned invalid JSON"
      );
    }

    const rate = data.rates?.[toCurrency];

    if (rate === undefined || rate === null) {
      throw new ExchangeRateError(
        "unsupported_currency",
        `Target currency ${toCurrency} is not supported`
      );
    }

    if (
      typeof rate !== "number" ||
      !Number.isFinite(rate) ||
      rate <= 0 ||
      rate > MAX_EXCHANGE_RATE
    ) {
      throw new ExchangeRateError(
        "invalid_rate",
        "Exchange rate is invalid"
      );
    }

    return rate;
  });
};

export const requestPlatformConversion = async (
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  options: FetchExchangeRateOptions = {}
): Promise<AuthoritativeConversionQuote> => {
  validateCurrencyCode(fromCurrency, "currency_not_found");
  validateCurrencyCode(toCurrency, "unsupported_currency");

  const baseUrl = validateSafeApiUrl(
    (options.platformApiUrl ?? PLATFORM_API_URL).trim()
  );

  const payload: PlatformConversionRequest = {
    from: fromCurrency,
    to: toCurrency,
    amount: String(amount),
  };

  return executeWithSignalAndTimeout(options, async (signal) => {
    const response = await fetch(`${baseUrl}/api/v1/convert`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new ExchangeRateError(
          "currency_not_found",
          "Currency was not found in Meridian API",
          response.status
        );
      }

      if (response.status === 422) {
        throw new ExchangeRateError(
          "unsupported_currency",
          "Currency pair is not supported by Meridian API",
          response.status
        );
      }

      if (response.status === 429) {
        throw new ExchangeRateError(
          "rate_limit",
          "Meridian API rate limit exceeded",
          response.status
        );
      }

      throw new ExchangeRateError(
        "unexpected_http_status",
        `Unexpected HTTP status: ${response.status}`,
        response.status
      );
    }

    let data: PlatformConversionResponse;
    try {
      data = await response.json();
    } catch {
      throw new ExchangeRateError(
        "invalid_response",
        "Meridian API returned invalid JSON"
      );
    }

    const rate = parseDecimalValue(data?.rate);
    const convertedAmount = parseDecimalValue(data?.convertedAmount);

    if (
      !Number.isFinite(rate) ||
      rate <= 0 ||
      rate > MAX_EXCHANGE_RATE ||
      !Number.isFinite(convertedAmount) ||
      convertedAmount < 0
    ) {
      throw new ExchangeRateError(
        "invalid_rate",
        "Meridian API returned an invalid rate or converted amount"
      );
    }

    if (
      typeof data.quoteTimestamp !== "string" ||
      Number.isNaN(Date.parse(data.quoteTimestamp)) ||
      typeof data.provider !== "string" ||
      data.provider.trim().length === 0
    ) {
      throw new ExchangeRateError(
        "invalid_response",
        "Meridian API response is missing provenance metadata"
      );
    }

    return {
      convertedAmount,
      rate,
      exactResult: String(data.convertedAmount),
      exactRate: String(data.rate),
      roundingPolicy: data.roundingPolicy ?? "BankersEven",
      quoteTimestamp: data.quoteTimestamp,
      provider: data.provider,
      isStale: Boolean(data.isStale),
    };
  });
};
