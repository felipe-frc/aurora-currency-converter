export function syncDocumentSeo(params: {
  title: string;
  description: string;
  language: string;
  pathname: string;
  noindex?: boolean;
}): void {
  if (typeof document === "undefined") return;

  const fullTitle = `${params.title} · Meridian — Global Financial Intelligence`;
  document.title = fullTitle;
  document.documentElement.lang = params.language;

  const upsertMeta = (attr: "name" | "property", key: string, content: string) => {
    let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.content = content;
  };

  upsertMeta("name", "description", params.description);
  upsertMeta("property", "og:title", fullTitle);
  upsertMeta("property", "og:description", params.description);
  upsertMeta("property", "og:locale", params.language === "pt-BR" ? "pt_BR" : "en_US");
  upsertMeta("name", "twitter:title", fullTitle);
  upsertMeta("name", "twitter:description", params.description);
  upsertMeta("name", "robots", params.noindex ? "noindex, follow" : "index, follow");

  const configuredSiteUrl = (import.meta.env.VITE_SITE_URL || "").trim().replace(/\/$/, "");
  const origin = configuredSiteUrl || (typeof window !== "undefined" ? window.location.origin : "");
  if (origin) {
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = `${origin}${params.pathname === "/" ? "/" : params.pathname}`;
  }
}
