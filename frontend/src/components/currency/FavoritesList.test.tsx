import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FavoritesList } from "@/components/currency/FavoritesList";
import { LanguageProvider } from "@/contexts/LanguageContext";
import type { Favorite } from "@/types/currency";

describe("FavoritesList", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns null when favorites list is empty", () => {
    const { container } = render(
      <LanguageProvider defaultLanguage="pt-BR">
        <FavoritesList
          favorites={[]}
          maxFavoritesLength={20}
          cardStyle={{}}
          onApplyFavorite={vi.fn()}
          onRemoveFavorite={vi.fn()}
          onClearFavorites={vi.fn()}
        />
      </LanguageProvider>
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("applies, removes, and clears favorites through user actions", async () => {
    const user = userEvent.setup();
    const favorites: Favorite[] = [
      { from: "BRL", to: "USD" },
      { from: "EUR", to: "JPY" },
    ];
    const onApplyFavorite = vi.fn();
    const onRemoveFavorite = vi.fn();
    const onClearFavorites = vi.fn();

    render(
      <LanguageProvider defaultLanguage="pt-BR">
        <FavoritesList
          favorites={favorites}
          maxFavoritesLength={20}
          cardStyle={{}}
          onApplyFavorite={onApplyFavorite}
          onRemoveFavorite={onRemoveFavorite}
          onClearFavorites={onClearFavorites}
        />
      </LanguageProvider>
    );

    expect(
      screen.getByRole("heading", { name: "Favoritos (2/20)" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Usar BRL Para USD" }));
    expect(onApplyFavorite).toHaveBeenCalledWith({ from: "BRL", to: "USD" });

    await user.click(
      screen.getByRole("button", { name: "Remover favorito EUR Para JPY" })
    );
    expect(onRemoveFavorite).toHaveBeenCalledWith("EUR", "JPY");

    await user.click(
      screen.getByRole("button", { name: "Limpar favoritos" })
    );
    expect(onClearFavorites).toHaveBeenCalledTimes(1);
  });
});
