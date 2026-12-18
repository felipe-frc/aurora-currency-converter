import { FlagImage } from "@/components/currency/FlagImage";
import { PageHeader } from "@/components/portal/PageHeader";
import { EmptyCard } from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { usePortalFavorites } from "@/hooks/usePortalFavorites";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { localizeAssetClass } from "@/utils/financialFormatters";
import { BarChart3, Building2, Coins, Flame, Globe2, Star as PageIcon, Search, Star, Trash2, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "wouter";

const ASSET_CLASS_ORDER = [
  "FiatCurrency",
  "EconomicIndicator",
  "Commodity",
  "Cryptocurrency",
  "Equity",
  "MarketIndex",
] as const;

function FavoriteCategoryIcon({ assetClass }: { assetClass: string }) {
  switch (assetClass) {
    case "FiatCurrency":
      return <TrendingUp className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
    case "EconomicIndicator":
      return <Globe2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
    case "Commodity":
      return <Flame className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
    case "Cryptocurrency":
      return <Coins className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
    case "Equity":
      return <Building2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
    case "MarketIndex":
      return <BarChart3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
    default:
      return <Star className="h-3.5 w-3.5 text-warning" aria-hidden="true" />;
  }
}

function extractFlagCode(canonicalId: string): string | null {
  const parts = canonicalId.split(":");
  const market = parts[1]?.toUpperCase();
  if (market === "BR" || market === "US" || market === "EU") return market;
  return null;
}

export default function FavoritesPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const { favorites, removeFavorite, clearFavorites } = usePortalFavorites();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [confirmClear, setConfirmClear] = useState(false);

  const availableCategories = useMemo(() => {
    const present = new Set(favorites.map((f) => f.assetClass));
    return ASSET_CLASS_ORDER.filter((c) => present.has(c));
  }, [favorites]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return favorites.filter((item) => {
      if (categoryFilter !== "ALL" && item.assetClass !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        localizeAssetClass(item.assetClass, language).toLowerCase().includes(q)
      );
    });
  }, [favorites, categoryFilter, search, language]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const list = map.get(item.assetClass) ?? [];
      list.push(item);
      map.set(item.assetClass, list);
    }
    const orderedKeys = [
      ...ASSET_CLASS_ORDER.filter((k) => map.has(k)),
      ...[...map.keys()].filter((k) => !ASSET_CLASS_ORDER.includes(k as (typeof ASSET_CLASS_ORDER)[number])),
    ];
    return orderedKeys.map((key) => ({ assetClass: key, items: map.get(key)! }));
  }, [filtered]);

  return (
    <div className="intelligence-page page-favorites">
      <PageHeader title={t.favorites.title} description={t.favorites.subtitle} eyebrow={isPt ? "Sua watchlist" : "Your watchlist"} icon={PageIcon}>{favorites.length > 0 && (
        <div className="flex items-center gap-2">
          {confirmClear ? (
            <>
              <span className="text-xs text-muted-foreground">
                {isPt ? "Remover todos os favoritos?" : "Remove all favorites?"}
              </span>
              <button
                type="button"
                onClick={() => {
                  clearFavorites();
                  setConfirmClear(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-destructive bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground hover:opacity-90"
              >
                {isPt ? "Confirmar" : "Confirm"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="action-button"
              >
                {isPt ? "Cancelar" : "Cancel"}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.favorites.clearAll}
            </button>
          )}
        </div>
      )}</PageHeader>

      {favorites.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isPt ? "Pesquisar favoritos…" : "Search favorites…"}
              aria-label={isPt ? "Pesquisar favoritos" : "Search favorites"}
              className="control-input w-full pl-9"
            />
          </div>

          {availableCategories.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={isPt ? "Filtrar favoritos por categoria" : "Filter favorites by category"}>
              <button
                type="button"
                aria-pressed={categoryFilter === "ALL"}
                onClick={() => setCategoryFilter("ALL")}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${categoryFilter === "ALL"
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
              >
                {isPt ? "Todos" : "All"} ({favorites.length})
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${categoryFilter === cat
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                >
                  {localizeAssetClass(cat, language)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {favorites.length === 0 ? (
        <EmptyCard message={t.favorites.empty} />
      ) : grouped.length === 0 ? (
        <EmptyCard
          message={
            isPt
              ? "Nenhum favorito encontrado para o filtro aplicado."
              : "No favorites match the current filter."
          }
        />
      ) : (
        <div className="space-y-6">
          {grouped.map((group) => (
            <section key={group.assetClass} className="space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                <FavoriteCategoryIcon assetClass={group.assetClass} />
                <span>{localizeAssetClass(group.assetClass, language)}</span>
                <span className="text-xs font-normal">({group.items.length})</span>
              </h2>
              <div className="watchlist-register financial-surface">
                {group.items.map((item) => {
                  const flagCode = extractFlagCode(item.canonicalId);
                  return (
                    <div
                      key={item.canonicalId}
                      className="watchlist-row"
                    >
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                          {flagCode ? (
                            <FlagImage countryCode={flagCode} original decorative />
                          ) : (
                            <Star className="h-3 w-3 fill-warning text-warning" aria-hidden="true" />
                          )}
                          <span>{localizeAssetClass(item.assetClass, language)}</span>
                        </span>
                        <h3 className="mt-1 text-sm font-bold text-foreground">{item.symbol}</h3>
                        <p className="text-xs text-muted-foreground">{item.name}</p>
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
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
