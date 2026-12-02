import { useCallback } from "react";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import type { PortalFavoriteItem } from "@/types/platform";

const STORAGE_KEY = "aurora_portal_favorites_v1";

function isValidFavoriteArray(value: unknown): value is PortalFavoriteItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof (item as PortalFavoriteItem).canonicalId === "string" &&
        typeof (item as PortalFavoriteItem).symbol === "string" &&
        typeof (item as PortalFavoriteItem).route === "string"
    )
  );
}

export function usePortalFavorites() {
  const [favorites, setFavorites] = useLocalStorage<PortalFavoriteItem[]>(
    STORAGE_KEY,
    [],
    isValidFavoriteArray
  );

  const isFavorite = useCallback(
    (canonicalId: string) =>
      favorites.some((item) => item.canonicalId === canonicalId),
    [favorites]
  );

  const toggleFavorite = useCallback(
    (item: Omit<PortalFavoriteItem, "addedAt">) => {
      setFavorites((prev) => {
        const exists = prev.some((f) => f.canonicalId === item.canonicalId);
        if (exists) {
          return prev.filter((f) => f.canonicalId !== item.canonicalId);
        }
        return [
          { ...item, addedAt: new Date().toISOString() },
          ...prev.slice(0, 49),
        ];
      });
    },
    [setFavorites]
  );

  const removeFavorite = useCallback(
    (canonicalId: string) => {
      setFavorites((prev) => prev.filter((f) => f.canonicalId !== canonicalId));
    },
    [setFavorites]
  );

  const clearFavorites = useCallback(() => {
    setFavorites([]);
  }, [setFavorites]);

  return {
    favorites,
    isFavorite,
    toggleFavorite,
    removeFavorite,
    clearFavorites,
  };
}
