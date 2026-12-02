import { Link } from "wouter";
import { Star, Trash2 } from "lucide-react";
import { EmptyCard } from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { usePortalFavorites } from "@/hooks/usePortalFavorites";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { localizeAssetClass } from "@/utils/financialFormatters";

export default function FavoritesPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const { favorites, removeFavorite, clearFavorites } = usePortalFavorites();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.favorites.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.favorites.subtitle}</p>
        </div>
        {favorites.length > 0 && (
          <button
            type="button"
            onClick={clearFavorites}
            className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t.favorites.clearAll}
          </button>
        )}
      </div>

      {favorites.length === 0 ? (
        <EmptyCard message={t.favorites.empty} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {favorites.map((item) => (
            <div
              key={item.canonicalId}
              className="flex items-start justify-between gap-3 rounded-2xl border border-border/60 bg-card/70 p-4 backdrop-blur-md"
            >
              <div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  {localizeAssetClass(item.assetClass, language)}
                </span>
                <h3 className="mt-1 text-sm font-bold text-foreground">{item.symbol}</h3>
                <p className="text-xs text-muted-foreground">{item.name}</p>
                <p className="mt-1 font-mono text-[10px] text-muted-foreground">{item.canonicalId}</p>
                <Link
                  href={item.route}
                  className="mt-2 inline-block text-xs font-medium text-primary hover:underline"
                >
                  {isPt ? "Abrir módulo →" : "Open module →"}
                </Link>
              </div>
              <button
                type="button"
                onClick={() => removeFavorite(item.canonicalId)}
                aria-label={isPt ? `Remover ${item.symbol}` : `Remove ${item.symbol}`}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
