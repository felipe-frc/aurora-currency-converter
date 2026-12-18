import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/useLanguage";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import {
  fetchExchangeRate,
  getExchangeRateErrorCode,
  isPlatformApiConfigured,
  requestPlatformConversion,
} from "@/services/exchangeService";
import type { ConversionResult, Favorite } from "@/types/currency";
import { multiplyCurrency } from "@/utils/currencyCalculations";

const MAX_HISTORY_LENGTH = 50;
const MAX_FAVORITES_LENGTH = 20;
export const MAX_CONVERSION_AMOUNT = 1_000_000_000_000;
const CURRENCY_CODE_PATTERN = /^[A-Z0-9]{3}$/;

const STORAGE_KEYS = {
  history: "currency_history",
  favorites: "currency_favorites",
} as const;

const isObject = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null;
};

const isFinitePositiveAmount = (value: unknown): value is number => {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= MAX_CONVERSION_AMOUNT
  );
};

const validateConversionData = (data: unknown): data is ConversionResult[] => {
  if (!Array.isArray(data) || data.length > MAX_HISTORY_LENGTH) {
    return false;
  }

  return data.every(
    (item) =>
      isObject(item) &&
      typeof item.from === "string" &&
      CURRENCY_CODE_PATTERN.test(item.from) &&
      typeof item.to === "string" &&
      CURRENCY_CODE_PATTERN.test(item.to) &&
      isFinitePositiveAmount(item.amount) &&
      typeof item.result === "number" &&
      Number.isFinite(item.result) &&
      item.result >= 0 &&
      typeof item.rate === "number" &&
      Number.isFinite(item.rate) &&
      item.rate > 0 &&
      (item.exactResult === undefined || typeof item.exactResult === "string" && Number(item.exactResult) === item.result && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(item.exactResult)) &&
      (item.exactRate === undefined || typeof item.exactRate === "string" && Number(item.exactRate) === item.rate && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(item.exactRate)) &&
      (item.roundingPolicy === undefined || typeof item.roundingPolicy === "string") &&
      typeof item.timestamp === "string" &&
      !Number.isNaN(Date.parse(item.timestamp))
  );
};

const validateFavoritesData = (data: unknown): data is Favorite[] => {
  if (!Array.isArray(data) || data.length > MAX_FAVORITES_LENGTH) {
    return false;
  }

  return data.every(
    (item) =>
      isObject(item) &&
      typeof item.from === "string" &&
      CURRENCY_CODE_PATTERN.test(item.from) &&
      typeof item.to === "string" &&
      CURRENCY_CODE_PATTERN.test(item.to)
  );
};

const createDirectConversionResult = (
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rate: number
): ConversionResult => {
  const exactResult = multiplyCurrency(String(amount), String(rate), toCurrency, "AwayFromZero");
  return {
    from: fromCurrency,
    to: toCurrency,
    amount,
    result: Number(exactResult),
    exactResult,
    exactRate: String(rate),
    roundingPolicy: "AwayFromZero",
    rate,
    timestamp: new Date().toISOString(),
  };
};

export function useCurrencyConverter({ autoQuote = false, initialFrom = "BRL", initialTo = "USD" }: { autoQuote?: boolean; initialFrom?: string; initialTo?: string } = {}) {
  const { t } = useLanguage();
  const activeControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const quotes = useRef(new Map<string, { value: ConversionResult; expires: number }>());
  const latestAmount = useRef("100");

  const [amount, setAmountState] = useState("100");
  const [fromCurrency, setFromCurrencyState] = useState(initialFrom);
  const [toCurrency, setToCurrencyState] = useState(initialTo);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [reference, setReference] = useState<ConversionResult | null>(null);
  const [error, setError] = useState<string>();
  const cachedConversion = useCallback((raw: string, from: string, to: string): ConversionResult | null => {
    const cached = quotes.current.get(`${from}/${to}`), value = Number(raw);
    if (!cached || cached.expires <= Date.now() || !raw.trim() || !Number.isFinite(value) || value <= 0 || value > MAX_CONVERSION_AMOUNT) return null;
    const exactResult = multiplyCurrency(raw, cached.value.exactRate ?? String(cached.value.rate), to, cached.value.roundingPolicy ?? "BankersEven");
    return { ...cached.value, amount: value, result: Number(exactResult), exactResult };
  }, []);

  const [history, setHistory] = useLocalStorage<ConversionResult[]>(
    STORAGE_KEYS.history,
    [],
    validateConversionData
  );

  const [favorites, setFavorites] = useLocalStorage<Favorite[]>(
    STORAGE_KEYS.favorites,
    [],
    validateFavoritesData
  );

  const abortActiveRequest = useCallback(() => {
    requestIdRef.current += 1;
    activeControllerRef.current?.abort();
    activeControllerRef.current = null;
    setLoading(false);
  }, []);

  useEffect(() => {
    return () => {
      abortActiveRequest();
    };
  }, [abortActiveRequest]);

  const setAmount = useCallback(
    (nextAmount: string) => {
      if (!autoQuote) abortActiveRequest();
      latestAmount.current = nextAmount;
      setAmountState(nextAmount);
      setResult(cachedConversion(nextAmount, fromCurrency, toCurrency));
      setError(undefined);
    },
    [abortActiveRequest, autoQuote, cachedConversion, fromCurrency, toCurrency]
  );

  const setFromCurrency = useCallback(
    (nextCurrency: string) => {
      abortActiveRequest();
      setFromCurrencyState(nextCurrency);
      const cached = cachedConversion(amount, nextCurrency, toCurrency);
      setResult(cached); setReference(cached); setError(undefined);
    },
    [abortActiveRequest, cachedConversion, amount, toCurrency]
  );

  const setToCurrency = useCallback(
    (nextCurrency: string) => {
      abortActiveRequest();
      setToCurrencyState(nextCurrency);
      const cached = cachedConversion(amount, fromCurrency, nextCurrency);
      setResult(cached); setReference(cached); setError(undefined);
    },
    [abortActiveRequest, cachedConversion, amount, fromCurrency]
  );

  const recordConversion = useCallback((value: ConversionResult) => {
    setHistory(previous => {
      const last = previous[0];
      if (last && last.from === value.from && last.to === value.to && last.amount === value.amount &&
          (last.exactRate ?? last.rate) === (value.exactRate ?? value.rate) &&
          (last.exactResult ?? last.result) === (value.exactResult ?? value.result)) return previous;
      return [{ ...value, timestamp: new Date().toISOString() }, ...previous].slice(0, MAX_HISTORY_LENGTH);
    });
  }, [setHistory]);

  const storeConversion = useCallback(
    (conversionData: ConversionResult, record = true, fresh = true) => {
      if (fresh) quotes.current.set(`${conversionData.from}/${conversionData.to}`, { value: conversionData, expires: Date.now() + 60_000 });
      setResult(autoQuote && Number(latestAmount.current) !== conversionData.amount ? cachedConversion(latestAmount.current, conversionData.from, conversionData.to) : conversionData);
      setReference(conversionData);
      if (record) recordConversion(conversionData);
    },
    [recordConversion, autoQuote, cachedConversion]
  );

  const getExchangeErrorMessage = useCallback(
    (error: unknown) => {
      const errorCode = getExchangeRateErrorCode(error);

      switch (errorCode) {
        case "currency_not_found":
          return t("baseCurrencyNotFound");
        case "rate_limit":
          return t("rateLimitExceeded");
        case "invalid_response":
          return t("invalidApiResponse");
        case "unsupported_currency":
          return t("unsupportedCurrency");
        case "invalid_rate":
          return t("invalidExchangeRate");
        case "timeout":
          return t("requestTimeout");
        case "network_error":
          return t("networkError");
        case "unexpected_http_status":
          return t("exchangeServiceUnavailable");
        default:
          return t("unknownError");
      }
    },
    [t]
  );

  const convertCurrency = useCallback(async (silent = false) => {
    const trimmedAmount = amount.trim();
    const numericAmount = Number(trimmedAmount);

    if (
      trimmedAmount.length === 0 ||
      !Number.isFinite(numericAmount) ||
      numericAmount <= 0 ||
      numericAmount > MAX_CONVERSION_AMOUNT
    ) {
      if (!silent) toast.error(t("invalidAmount"));
      return;
    }
    setError(undefined);
    const cached = cachedConversion(trimmedAmount, fromCurrency, toCurrency);
    if (cached) { storeConversion(cached, !silent, false); return; }

    if (fromCurrency === toCurrency) {
      abortActiveRequest();
      const conversionData = createDirectConversionResult(
        numericAmount,
        fromCurrency,
        toCurrency,
        1
      );

      storeConversion(conversionData, !silent);
      if (!silent) toast.success(t("conversionSuccess"));
      return;
    }

    abortActiveRequest();

    const requestId = requestIdRef.current;
    const controller = new AbortController();

    activeControllerRef.current = controller;
    setLoading(true);

    try {
      const usePlatformApi =
        typeof isPlatformApiConfigured === "function" &&
        isPlatformApiConfigured();

      let conversionData: ConversionResult;

      if (usePlatformApi) {
        const quote = await requestPlatformConversion(
          numericAmount,
          fromCurrency,
          toCurrency,
          { signal: controller.signal }
        );

        conversionData = {
          from: fromCurrency,
          to: toCurrency,
          amount: numericAmount,
          result: quote.convertedAmount,
          rate: quote.rate,
          timestamp: new Date().toISOString(),
          quoteTimestamp: quote.quoteTimestamp,
          provider: quote.provider,
          isStale: quote.isStale,
          exactResult: quote.exactResult,
          exactRate: quote.exactRate,
          roundingPolicy: quote.roundingPolicy,
        };
      } else {
        const rate = await fetchExchangeRate(fromCurrency, toCurrency, {
          signal: controller.signal,
        });

        conversionData = createDirectConversionResult(
          numericAmount,
          fromCurrency,
          toCurrency,
          rate
        );
      }

      if (requestIdRef.current !== requestId) {
        return;
      }

      storeConversion(conversionData, !silent);
      if (!silent) toast.success(t("conversionSuccess"));
    } catch (error) {
      const errorCode = getExchangeRateErrorCode(error);
      if (errorCode === "aborted") {
        return;
      }

      setError(getExchangeErrorMessage(error));
      if (!silent) toast.error(`${t("errorPrefix")}: ${getExchangeErrorMessage(error)}`);
      console.error("Currency conversion failed:", {
        code: errorCode ?? "unexpected_error",
      });
    } finally {
      if (requestIdRef.current === requestId) {
        activeControllerRef.current = null;
        setLoading(false);
      }
    }
  }, [
    abortActiveRequest,
    amount,
    fromCurrency,
    getExchangeErrorMessage,
    storeConversion,
    t,
    toCurrency,
    cachedConversion,
  ]);

  const refreshPair = useEffectEvent(() => { void convertCurrency(true); });
  const validAmount = Number(amount) > 0 && Number(amount) <= MAX_CONVERSION_AMOUNT;
  const needsQuote = autoQuote && validAmount && !result && !loading && !error;
  useEffect(() => {
    if (!needsQuote) return;
    const timer = window.setTimeout(refreshPair, 180);
    return () => window.clearTimeout(timer);
  }, [needsQuote, fromCurrency, toCurrency]);

  // A default preview is not a user conversion. Only persist settled edits.
  const edited = useRef(false);
  const previousInput = useRef({ amount, fromCurrency, toCurrency });
  useEffect(() => {
    const previous = previousInput.current;
    if (previous.amount !== amount || previous.fromCurrency !== fromCurrency || previous.toCurrency !== toCurrency) edited.current = true;
    previousInput.current = { amount, fromCurrency, toCurrency };
    if (!edited.current || !autoQuote || !result || error || loading || result.from !== fromCurrency ||
        result.to !== toCurrency || result.amount !== Number(amount)) return;
    const timer = window.setTimeout(() => {
      if (!edited.current) return;
      edited.current = false;
      recordConversion(result);
    }, 750);
    return () => window.clearTimeout(timer);
  }, [amount, autoQuote, error, fromCurrency, loading, recordConversion, result, toCurrency]);

  const swapCurrencies = useCallback(() => {
    abortActiveRequest();
    setFromCurrencyState(toCurrency);
    setToCurrencyState(fromCurrency);
    const cached = cachedConversion(amount, toCurrency, fromCurrency);
    setResult(cached); setReference(cached); setError(undefined);
  }, [abortActiveRequest, amount, cachedConversion, fromCurrency, toCurrency]);

  const addToFavorites = useCallback(() => {
    if (favorites.length >= MAX_FAVORITES_LENGTH) {
      toast.error(`${t("favoriteLimit")}: ${MAX_FAVORITES_LENGTH}`);
      return;
    }

    const favoriteExists = favorites.some(
      (favorite) => favorite.from === fromCurrency && favorite.to === toCurrency
    );

    if (favoriteExists) {
      toast.info(t("favoriteAlreadyExists"));
      return;
    }

    const newFavorite: Favorite = {
      from: fromCurrency,
      to: toCurrency,
    };

    setFavorites((previousFavorites) =>
      [...previousFavorites, newFavorite].slice(0, MAX_FAVORITES_LENGTH)
    );

    toast.success(t("favoriteAdded"));
  }, [favorites, fromCurrency, setFavorites, t, toCurrency]);

  const removeFavorite = useCallback(
    (from: string, to: string) => {
      setFavorites((previousFavorites) =>
        previousFavorites.filter(
          (favorite) => !(favorite.from === from && favorite.to === to)
        )
      );

      toast.success(t("favoriteRemoved"));
    },
    [setFavorites, t]
  );

  const clearHistory = useCallback(() => {
    edited.current = false;
    setHistory([]);
    if (!autoQuote) { abortActiveRequest(); setResult(null); }
    toast.success(t("historyCleared"));
  }, [abortActiveRequest, autoQuote, setHistory, t]);

  const clearFavorites = useCallback(() => {
    setFavorites([]);
    toast.success(t("favoritesCleared"));
  }, [setFavorites, t]);

  const applyFavorite = useCallback(
    (favorite: Favorite) => {
      abortActiveRequest();
      setFromCurrencyState(favorite.from);
      setToCurrencyState(favorite.to);
      const cached = cachedConversion(amount, favorite.from, favorite.to);
      setResult(cached); setReference(cached); setError(undefined);
    },
    [abortActiveRequest, amount, cachedConversion]
  );

  return {
    amount,
    setAmount,
    fromCurrency,
    setFromCurrency,
    toCurrency,
    setToCurrency,
    result,
    loading,
    reference,
    error,
    history,
    favorites,
    maxHistoryLength: MAX_HISTORY_LENGTH,
    maxFavoritesLength: MAX_FAVORITES_LENGTH,
    convertCurrency,
    swapCurrencies,
    addToFavorites,
    removeFavorite,
    clearHistory,
    clearFavorites,
    applyFavorite,
  };
}
