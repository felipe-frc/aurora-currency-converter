import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePortalFavorites } from "@/hooks/usePortalFavorites";

describe("usePortalFavorites", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("toggles, checks, removes, and clears local favorites", () => {
    const { result } = renderHook(() => usePortalFavorites());
    expect(result.current.favorites).toEqual([]);

    act(() => {
      result.current.toggleFavorite({
        canonicalId: "FX:GLOBAL:USD_BRL",
        symbol: "USD/BRL",
        name: "USD → BRL",
        assetClass: "FiatCurrency",
        route: "/fx",
      });
    });

    expect(result.current.favorites).toHaveLength(1);
    expect(result.current.isFavorite("FX:GLOBAL:USD_BRL")).toBe(true);

    act(() => {
      result.current.toggleFavorite({
        canonicalId: "ECON:BR:BR_SELIC_TARGET",
        symbol: "BR_SELIC_TARGET",
        name: "Selic Meta",
        assetClass: "EconomicIndicator",
        route: "/economics",
      });
    });

    expect(result.current.favorites).toHaveLength(2);

    act(() => {
      result.current.removeFavorite("FX:GLOBAL:USD_BRL");
    });
    expect(result.current.isFavorite("FX:GLOBAL:USD_BRL")).toBe(false);
    expect(result.current.favorites).toHaveLength(1);

    act(() => {
      result.current.clearFavorites();
    });
    expect(result.current.favorites).toEqual([]);
  });
});
