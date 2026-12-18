const GA4_ID_PATTERN = /^G-[A-Z0-9]{6,16}$/i;
const GA4_SCRIPT_ID = "meridian-ga4-script";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let initializedForId: string | null = null;
let lastTrackedPath: string | null = null;

export function getGa4MeasurementId(): string | null {
  const raw = (import.meta.env.VITE_GA4_MEASUREMENT_ID || "").trim();
  if (!raw || !GA4_ID_PATTERN.test(raw)) {
    return null;
  }
  return raw.toUpperCase();
}

export function isGa4Configured(): boolean {
  return getGa4MeasurementId() !== null;
}

function ensureGtagStub(): void {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }
}

export function clearAnalyticsCookies(): void {
  if (typeof document === "undefined" || !document.cookie) return;
  const host = typeof window !== "undefined" ? window.location.hostname : "";
  const cookieNames = document.cookie
    .split(";")
    .map((entry) => entry.split("=")[0]?.trim())
    .filter((name): name is string => Boolean(name && /^(_ga|_gid|_gat)/i.test(name)));

  for (const name of cookieNames) {
    document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
    if (host && host !== "localhost") {
      document.cookie = `${name}=; Max-Age=0; path=/; domain=.${host}; SameSite=Lax`;
    }
  }
}

function initializeGa4(measurementId: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (initializedForId === measurementId) return;

  ensureGtagStub();
  window.gtag?.("consent", "default", {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    wait_for_update: 500,
  });

  if (!document.getElementById(GA4_SCRIPT_ID)) {
    const script = document.createElement("script");
    script.id = GA4_SCRIPT_ID;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    document.head.appendChild(script);
  }

  window.gtag?.("js", new Date());
  window.gtag?.("config", measurementId, {
    send_page_view: false,
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  initializedForId = measurementId;
}

export function syncGa4Consent(analyticsGranted: boolean): void {
  const measurementId = getGa4MeasurementId();
  if (!measurementId || typeof window === "undefined") {
    return;
  }

  if (analyticsGranted) {
    initializeGa4(measurementId);
    window.gtag?.("consent", "update", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    return;
  }

  if (initializedForId) {
    window.gtag?.("consent", "update", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }
  lastTrackedPath = null;
  clearAnalyticsCookies();
}

export function sanitizeAnalyticsPath(rawPath: string): string {
  const withoutQuery = rawPath.split("?")[0]?.split("#")[0] || "/";
  return withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
}

export function trackSpaPageView(rawPath: string, analyticsGranted: boolean): void {
  if (!analyticsGranted) return;
  const measurementId = getGa4MeasurementId();
  if (!measurementId || typeof window === "undefined") return;

  const cleanPath = sanitizeAnalyticsPath(rawPath);
  if (cleanPath === lastTrackedPath) return;

  initializeGa4(measurementId);
  lastTrackedPath = cleanPath;
  window.gtag?.("event", "page_view", {
    page_path: cleanPath,
    page_title: typeof document !== "undefined" ? document.title : "Meridian",
  });
}

export function resetAnalyticsStateForTests(): void {
  initializedForId = null;
  lastTrackedPath = null;
}
