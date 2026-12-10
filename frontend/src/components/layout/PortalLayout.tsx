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
  LayoutGrid,
  Search,
  ShieldCheck,
  Star,
  TrendingUp,
} from "lucide-react";
import { LanguageToggle } from "@/components/language/LanguageToggle";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import type { SearchableAsset } from "@/types/platform";
import { localizeAssetClass } from "@/utils/financialFormatters";

export function PortalLayout({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation();
  const { language } = useLanguage();
  const t = getPortalCopy(language);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchableAsset[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const navItems = [
    { href: "/", label: t.nav.overview, icon: LayoutGrid },
    { href: "/fx", label: t.nav.fx, icon: ArrowLeftRight },
    { href: "/economics", label: t.nav.economics, icon: Globe2 },
    { href: "/commodities", label: t.nav.commodities, icon: Flame },
    { href: "/calendar", label: t.nav.calendar, icon: Calendar },
    { href: "/calculators", label: t.nav.calculators, icon: Calculator },
    { href: "/markets/br-equities", label: t.nav.brEquities, icon: TrendingUp },
    { href: "/markets/global-equities", label: t.nav.globalEquities, icon: BarChart3 },
    { href: "/markets/indices", label: t.nav.indices, icon: BarChart3 },
    { href: "/markets/crypto", label: t.nav.crypto, icon: Coins },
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
    <div className="portal-shell">
      <a href="#main-content" className="skip-link">{language === "pt-BR" ? "Pular para o conteúdo" : "Skip to content"}</a>
      <header className="portal-header">
        <div className="portal-container portal-topbar">
          <div className="portal-brand">
            <Link href="/" className="portal-logo" aria-label="Aurora FX">
              Aurora <span>FX</span>
            </Link>
            <span className="portal-brand-subtitle">{t.brandSubtitle}</span>
          </div>

          <div className="portal-search" onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false);
          }} onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.querySelector("input")?.focus();
              setSearchOpen(false);
            }
          }}>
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
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="portal-search-input"
                aria-controls={searchOpen && searchQuery.trim() ? "portal-search-results" : undefined}
              />
            </div>

            {searchOpen && searchQuery.trim().length > 0 && (
              <div
                id="portal-search-results"
                role="region"
                aria-label={language === "pt-BR" ? "Resultados da pesquisa" : "Search results"}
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
                        <p className="text-xs text-muted-foreground">
                          {asset.canonicalId} · {asset.provider}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${asset.isAvailable
                            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                            : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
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
          <div className="portal-utilities">
            <Link href="/favorites" className="portal-utility" aria-label={t.nav.favorites}>
              <Star size={18} className="portal-favorites-icon" aria-hidden="true" /><span className="utility-label">{t.nav.favorites}</span>
            </Link>
            <Link href="/sources" className="portal-utility" aria-label={language === "pt-BR" ? "Fontes" : "Sources"}>
              <ShieldCheck size={18} aria-hidden="true" /><span className="utility-label">{language === "pt-BR" ? "Fontes" : "Sources"}</span>
            </Link>
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>

        <nav aria-label={language === "pt-BR" ? "Navegação do portal" : "Portal navigation"} className="portal-nav">
          <div className="portal-container portal-nav-items">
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
                  aria-current={isActive ? "page" : undefined}
                  className={`portal-nav-link${isActive ? " is-active" : ""}`}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main id="main-content" className={location === "/" ? "observatory-main" : "portal-container portal-main"}>{children}</main>

      {location !== "/" && <footer className="portal-footer">
        <div className="portal-container portal-footer-content">
          <p>
            © {new Date().getFullYear()} Aurora FX ·{" "}
            {language === "pt-BR"
              ? "Portal público de inteligência financeira — dados oficiais com proveniência verificável."
              : "Public financial intelligence portal — verifiable official data with provenance."}
          </p>
          <Link href="/sources" className="portal-section-link">
            {language === "pt-BR" ? "Fontes, licenças & metodologia" : "Sources, licenses & methodology"}
          </Link>
        </div>
      </footer>}
    </div>
  );
}
