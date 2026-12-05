import { type ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowLeftRight,
  BarChart3,
  Calculator,
  Calendar,
  Coins,
  Flame,
  Globe2,
  LayoutDashboard,
  Menu,
  Search,
  ShieldCheck,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import type { SearchableAsset } from "@/types/platform";
import { localizeAssetClass } from "@/utils/financialFormatters";

export function PortalLayout({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation();
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchableAsset[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const navItems = [
    { href: "/", label: t.nav.overview, icon: LayoutDashboard },
    { href: "/fx", label: t.nav.fx, icon: ArrowLeftRight },
    { href: "/economics", label: t.nav.economics, icon: Globe2 },
    { href: "/commodities", label: t.nav.commodities, icon: Flame },
    { href: "/calendar", label: t.nav.calendar, icon: Calendar },
    { href: "/calculators", label: t.nav.calculators, icon: Calculator },
    { href: "/markets/br-equities", label: t.nav.brEquities, icon: TrendingUp },
    { href: "/markets/global-equities", label: t.nav.globalEquities, icon: BarChart3 },
    { href: "/markets/indices", label: t.nav.indices, icon: BarChart3 },
    { href: "/markets/crypto", label: t.nav.crypto, icon: Coins },
    { href: "/favorites", label: t.nav.favorites, icon: Star },
    { href: "/sources", label: language === "pt-BR" ? "Fontes" : "Sources", icon: ShieldCheck },
  ];

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || !isPlatformBackendConfigured()) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      platformApi
        .searchAssets(trimmed, undefined, 10, controller.signal)
        .then(setSearchResults)
        .catch(() => setSearchResults([]));
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const resolveAssetRoute = (asset: SearchableAsset) => {
    switch (asset.assetClass) {
      case "FiatCurrency":
        return "/fx";
      case "EconomicIndicator":
        return "/economics";
      case "Commodity":
        return "/commodities";
      case "Cryptocurrency":
        return "/markets/crypto";
      case "MarketIndex":
        return "/markets/indices";
      case "Equity":
        return asset.market === "US" || asset.canonicalId.startsWith("EQ:US:")
          ? "/markets/global-equities"
          : "/markets/br-equities";
      default:
        return "/markets/br-equities";
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 pr-28 sm:pr-32">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-lg border border-border/60 p-2 text-muted-foreground hover:bg-accent lg:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/" className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg">
              <span className="text-lg font-bold tracking-tight bg-gradient-to-r from-indigo-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                Aurora FX
              </span>
              <span className="hidden rounded-full border border-border/60 bg-card/70 px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline">
                {t.brandSubtitle}
              </span>
            </Link>
          </div>

          <div className="relative flex-1 max-w-md">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchQuery(next);
                  if (!next.trim()) setSearchResults([]);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="w-full rounded-xl border border-border/60 bg-card/70 py-1.5 pl-9 pr-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            {searchOpen && searchQuery.trim().length > 0 && (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-xl"
              >
                {searchResults.length === 0 ? (
                  <p className="p-3 text-xs text-muted-foreground">{t.searchEmpty}</p>
                ) : (
                  searchResults.map((asset) => (
                    <button
                      key={asset.canonicalId}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery("");
                        navigate(resolveAssetRoute(asset));
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent"
                    >
                      <div>
                        <p className="font-semibold text-foreground">
                          {asset.symbol} · {asset.names[language] ?? asset.names["en-US"] ?? asset.symbol}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {asset.canonicalId} · {asset.provider}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${asset.isAvailable
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          }`}
                      >
                        {localizeAssetClass(asset.assetClass, language)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <nav
          aria-label="Portal Navigation"
          className={`${mobileOpen ? "block" : "hidden"} border-t border-border/40 lg:block lg:pr-24`}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-4 py-2 lg:flex-nowrap lg:overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? location === "/"
                  : location === item.href || location.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isActive
                      ? "bg-primary/15 text-primary border border-primary/30"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto min-h-[calc(100vh-14rem)] max-w-7xl px-4 py-6">{children}</main>

      <footer className="mt-12 border-t border-border/50 bg-card/40 py-6 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row">
          <p>
            © 2026 Aurora FX ·{" "}
            {language === "pt-BR"
              ? "Portal público de inteligência financeira — dados oficiais com proveniência verificável."
              : "Public financial intelligence portal — verifiable official data with provenance."}
          </p>
          <Link href="/sources" className="font-medium text-primary hover:underline">
            {language === "pt-BR" ? "Fontes, Licenças & Metodologia →" : "Sources, Licenses & Methodology →"}
          </Link>
        </div>
      </footer>
    </div>
  );
}
