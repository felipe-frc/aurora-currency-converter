import { useQuery } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import {
  BackendUnavailableBanner,
  ErrorCard,
  FavoriteToggleButton,
  LoadingCard,
  ProvenanceBar,
  ProviderUnavailableCard,
} from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { usePortalFavorites } from "@/hooks/usePortalFavorites";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";

const MARKET_TABS = [
  { slug: "br-equities", key: "brEquities" as const },
  { slug: "global-equities", key: "globalEquities" as const },
  { slug: "indices", key: "indices" as const },
  { slug: "crypto", key: "crypto" as const },
];

export default function MarketsPage() {
  const [, params] = useRoute("/markets/:category");
  const category = params?.category || "br-equities";
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();
  const { isFavorite, toggleFavorite } = usePortalFavorites();

  const query = useQuery({
    queryKey: ["markets", category],
    queryFn: ({ signal }) => platformApi.getMarketCategory(category, signal),
    enabled: backendEnabled,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.markets.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.markets.subtitle}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {MARKET_TABS.map((item) => (
          <Link
            key={item.slug}
            href={`/markets/${item.slug}`}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              category === item.slug
                ? "bg-primary text-primary-foreground"
                : "border border-border/60 bg-card/70 text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.nav[item.key]}
          </Link>
        ))}
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : query.isLoading ? (
        <LoadingCard />
      ) : query.error ? (
        <ErrorCard message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : query.data && !query.data.isAvailable ? (
        <ProviderUnavailableCard
          reason={query.data.unavailabilityReason}
          provider={query.data.provider}
        />
      ) : query.data ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card/70 backdrop-blur-md">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/60 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Asset</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">24h %</th>
                  <th className="px-4 py-3">Volume</th>
                  <th className="px-4 py-3">Market Cap</th>
                  <th className="px-4 py-3">Favorite</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {query.data.items.map((asset) => (
                  <tr key={asset.canonicalId} className="hover:bg-accent/30">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-foreground">{asset.symbol}</p>
                      <p className="text-[11px] text-muted-foreground">{asset.name}</p>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {asset.price} {asset.tradingCurrency}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {asset.changePercent ? `${asset.changePercent}%` : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">{asset.volume ?? "—"}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{asset.marketCap ?? "—"}</td>
                    <td className="px-4 py-3">
                      <FavoriteToggleButton
                        active={isFavorite(asset.canonicalId)}
                        label={`Favorite ${asset.symbol}`}
                        onClick={() =>
                          toggleFavorite({
                            canonicalId: asset.canonicalId,
                            symbol: asset.symbol,
                            name: asset.name,
                            assetClass: asset.assetClass,
                            route: `/markets/${category}`,
                          })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {query.data.provider && (
            <ProvenanceBar
              provider={query.data.provider.displayName}
              attribution={query.data.provider.attributionText}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
