import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentProvider } from "@/contexts/ConsentContext";
import { CONSENT_STORAGE_KEY } from "@/contexts/consent";
import { ConsentControls } from "@/components/privacy/ConsentControls";
import PrivacyPage from "@/pages/PrivacyPage";
import TermsPage from "@/pages/TermsPage";
import { resetAnalyticsStateForTests } from "@/services/analytics";

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <LanguageProvider defaultLanguage="pt-BR">
      <ConsentProvider>
        {ui}
        <ConsentControls />
      </ConsentProvider>
    </LanguageProvider>
  );
}

describe("Privacy (LGPD), Consent Controls, and Terms of Use", () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllEnvs();
    resetAnalyticsStateForTests();
    document.getElementById("meridian-ga4-script")?.remove();
  });

  it("does not display an unnecessary cookie banner when GA4 is not configured", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "");
    renderWithProviders(<PrivacyPage />);
    expect(screen.queryByRole("region", { name: /Preferências de privacidade/i })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Política de Privacidade e Cookies/i })).toBeInTheDocument();
  });

  it("displays consent banner when GA4 is configured and allows rejecting or clearing local data", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123456");
    localStorage.setItem("aurora_fx_basket", JSON.stringify(["BRL", "EUR"]));

    renderWithProviders(<PrivacyPage />);
    const banner = screen.getByRole("region", { name: /Preferências de privacidade/i });
    expect(banner).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Rejeitar opcionais/i }));
    const stored = JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY) ?? "{}");
    expect(stored.analytics).toBe(false);
    expect(screen.queryByRole("region", { name: /Preferências de privacidade/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Limpar dados e preferências locais/i }));
    expect(localStorage.getItem("aurora_fx_basket")).toBeNull();
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBeNull();
  });

  it("renders Terms of Use with explicit CVM / non-financial-institution disclaimer", () => {
    renderWithProviders(<TermsPage />);
    expect(screen.getByRole("heading", { name: /Termos de Uso e Transparência Financeira/i })).toBeInTheDocument();
    expect(screen.getByText(/NÃO é instituição financeira autorizada/i)).toBeInTheDocument();
    expect(screen.getByText(/políticas de cancelamento pago e reembolso não se aplicam/i)).toBeInTheDocument();
  });
});
