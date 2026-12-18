import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentProvider } from "@/contexts/ConsentContext";
import { CONSENT_STORAGE_KEY } from "@/contexts/consent";
import { ConsentControls } from "@/components/privacy/ConsentControls";
import PrivacyPage from "@/pages/PrivacyPage";
import TermsPage from "@/pages/TermsPage";
import { resetAnalyticsStateForTests } from "@/services/analytics";

function renderWithProviders(ui: React.ReactElement, lang: "pt-BR" | "en-US" = "pt-BR") {
  return render(
    <LanguageProvider defaultLanguage={lang}>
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

  it("opens preferences dialog, toggles optional analytics, saves, accepts all, and closes on Escape", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123456");
    renderWithProviders(<PrivacyPage />);

    fireEvent.click(screen.getByRole("button", { name: /Personalizar/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    const checkbox = screen.getByLabelText(/Analíticos opcionais/i) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Salvar preferências/i }));
    expect(JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY) ?? "{}").analytics).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Gerenciar preferências de privacidade/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders Privacy and Terms pages in English (en-US) with consent acceptance", () => {
    vi.stubEnv("VITE_GA4_MEASUREMENT_ID", "G-TEST123456");
    renderWithProviders(
      <>
        <PrivacyPage />
        <TermsPage />
      </>,
      "en-US"
    );

    expect(screen.getByRole("heading", { name: /Privacy & Cookie Policy/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Terms of Use & Financial Transparency/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Accept optional/i }));
    expect(JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY) ?? "{}").analytics).toBe(true);
  });

  it("renders Terms of Use with explicit CVM / non-financial-institution disclaimer", () => {
    renderWithProviders(<TermsPage />);
    expect(screen.getByRole("heading", { name: /Termos de Uso e Transparência Financeira/i })).toBeInTheDocument();
    expect(screen.getByText(/NÃO é instituição financeira autorizada/i)).toBeInTheDocument();
    expect(screen.getByText(/políticas de cancelamento pago e reembolso não se aplicam/i)).toBeInTheDocument();
  });
});
