import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getGa4MeasurementId,
  resetAnalyticsStateForTests,
  sanitizeAnalyticsPath,
  syncGa4Consent,
  trackSpaPageView,
} from "@/services/analytics";

describe("GA4 analytics and Consent Mode v2", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetAnalyticsStateForTests();
    document.getElementById("meridian-ga4-script")?.remove();
    delete window.dataLayer;
    delete window.gtag;
  });

  it("remains completely disabled when VITE_GA4_MEASUREMENT_ID is unset or invalid", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "");
    expect(getGa4MeasurementId()).toBeNull();
    syncGa4Consent(true);
    trackSpaPageView("/economics", true);
    expect(document.getElementById("meridian-ga4-script")).toBeNull();
    expect(window.dataLayer).toBeUndefined();

    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "INVALID-123");
    expect(getGa4MeasurementId()).toBeNull();
  });

  it("blocks script loading when consent is denied and loads once with Consent Mode v2 when granted", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123456");

    syncGa4Consent(false);
    expect(document.getElementById("meridian-ga4-script")).toBeNull();

    syncGa4Consent(true);
    const script = document.getElementById("meridian-ga4-script") as HTMLScriptElement | null;
    expect(script).not.toBeNull();
    expect(script?.src).toContain("https://www.googletagmanager.com/gtag/js?id=G-TEST123456");

    const calls = window.dataLayer ?? [];
    expect(calls.some((entry) => Array.isArray(entry) && entry[0] === "consent" && entry[1] === "default")).toBe(true);
    expect(calls.some((entry) => Array.isArray(entry) && entry[0] === "consent" && entry[1] === "update")).toBe(true);
  });

  it("sanitizes query parameters and deduplicates consecutive SPA page views", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123456");
    expect(sanitizeAnalyticsPath("/calculators?amount=50000#ipca")).toBe("/calculators");

    syncGa4Consent(true);
    trackSpaPageView("/calculators?amount=50000", true);
    trackSpaPageView("/calculators?amount=99999", true);
    trackSpaPageView("/economics?code=US_BEA_GDP_NOMINAL", true);

    const pageViews = (window.dataLayer ?? []).filter(
      (entry) => Array.isArray(entry) && entry[0] === "event" && entry[1] === "page_view"
    );
    expect(pageViews).toHaveLength(2);
    expect((pageViews[0] as unknown[])[2]).toMatchObject({ page_path: "/calculators" });
    expect((pageViews[1] as unknown[])[2]).toMatchObject({ page_path: "/economics" });

    document.cookie = "_ga=GA1.1.123456.789; path=/";
    syncGa4Consent(false);
    const consentUpdates = (window.dataLayer ?? []).filter(
      (entry) => Array.isArray(entry) && entry[0] === "consent" && entry[1] === "update"
    );
    expect(consentUpdates.length).toBeGreaterThanOrEqual(2);
    expect(document.cookie).not.toContain("_ga=");
  });
});
