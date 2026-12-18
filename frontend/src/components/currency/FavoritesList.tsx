import { CurrencyIdentity } from "./CurrencyIdentity";
import { useLanguage } from "@/contexts/useLanguage";
import type { Favorite } from "@/types/currency";
import { ArrowRight, Star, Trash2 } from "lucide-react";
import type { CSSProperties } from "react";

type FavoritesListProps = { favorites: Favorite[]; maxFavoritesLength: number; cardStyle?: CSSProperties; onApplyFavorite: (favorite: Favorite) => void; onRemoveFavorite: (from: string, to: string) => void; onClearFavorites: () => void };
export function FavoritesList({ favorites, maxFavoritesLength, cardStyle, onApplyFavorite, onRemoveFavorite, onClearFavorites }: FavoritesListProps) {
  const { t } = useLanguage();
  if (!favorites.length) return null;
  return <section className="fx-favorites" style={cardStyle}><header className="fx-section-heading"><h3><Star size={17} aria-hidden="true" />{t("favorites")} ({favorites.length}/{maxFavoritesLength})</h3><button type="button" className="fx-icon-button" onClick={onClearFavorites} aria-label={t("clearFavorites")}><Trash2 size={17} /></button></header><div className="fx-favorite-list">{favorites.map(favorite => <div key={`${favorite.from}-${favorite.to}`}><button type="button" onClick={() => onApplyFavorite(favorite)} aria-label={`${t("useFavorite")} ${favorite.from} ${t("to")} ${favorite.to}`}><CurrencyIdentity code={favorite.from} /><ArrowRight size={14} aria-hidden="true" /><CurrencyIdentity code={favorite.to} /></button><button type="button" className="fx-icon-button" onClick={() => onRemoveFavorite(favorite.from, favorite.to)} aria-label={`${t("removeFavorite")} ${favorite.from} ${t("to")} ${favorite.to}`}><Trash2 size={15} /></button></div>)}</div></section>;
}
