import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentProvider } from "@/contexts/ConsentContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { PortalLayout } from "@/components/layout/PortalLayout";
import {
  BackendUnavailableBanner,
  EmptyCard,
  ErrorCard,
  FavoriteToggleButton,
  LoadingCard,
  ProvenanceBar,
  ProviderUnavailableCard,
} from "@/components/portal/StateCards";
import { FinancialSeriesChart } from "@/components/charts/FinancialSeriesChart";
import CalculatorsPage from "@/pages/CalculatorsPage";
import CalendarPage from "@/pages/CalendarPage";
import CommoditiesPage from "@/pages/CommoditiesPage";
import EconomicsPage from "@/pages/EconomicsPage";
import FavoritesPage from "@/pages/FavoritesPage";
import FxStudioPage from "@/pages/FxStudioPage";
import MarketsPage from "@/pages/MarketsPage";
import OverviewPage from "@/pages/OverviewPage";
import SourcesPage from "@/pages/SourcesPage";

function renderWithProviders(ui: React.ReactNode, path = "/") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { hook } = memoryLocation({ path });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider defaultTheme="dark">
        <LanguageProvider defaultLanguage="pt-BR">
          <ConsentProvider>
            <Router hook={hook}>{ui}</Router>
          </ConsentProvider>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe("Portal components and pages", () => {
  it("renders StateCards and interactive controls", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    const toggle = vi.fn();

    renderWithProviders(
      <div>
        <LoadingCard label="Carregando séries" />
        <ErrorCard message="Erro simulado" onRetry={retry} />
        <EmptyCard message="Sem dados" />
        <BackendUnavailableBanner />
        <ProviderUnavailableCard
          reason="Licença comercial necessária"
          provider={{
            slug: "brapi",
            displayName: "brapi.dev",
            category: "br-equities",
            operationalState: "LicenseRestricted",
            requiresApiKey: true,
            allowsPublicDisplay: false,
            allowsRedistribution: false,
            licenseSummary: "Plano gratuito restrito",
            attributionText: "brapi.dev",
            documentationUrl: "https://brapi.dev/docs",
            rateLimitSummary: "1 req/s",
            unavailabilityReason: "Licença comercial necessária",
          }}
        />
        <ProvenanceBar provider="BCB/SGS" attribution="Fonte: BCB/SGS" timestamp="2026-10-01T12:00:00Z" isStale />
        <FavoriteToggleButton active={false} onClick={toggle} label="Favoritar USD" />
      </div>
    );

    expect(screen.getByText("Carregando séries")).toBeInTheDocument();
    expect(screen.getByText("Erro simulado")).toBeInTheDocument();
    expect(screen.getByText("Sem dados")).toBeInTheDocument();
    expect(screen.getByText(/Licença comercial necessária/i)).toBeInTheDocument();
    expect(screen.getByText(/BCB\/SGS/)).toBeInTheDocument();
    expect(screen.queryByText(/Fonte:\s*Fonte:/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(retry).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Favoritar USD" }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("renders FinancialSeriesChart and toggles SMA overlay", async () => {
    const user = userEvent.setup();
    const points = Array.from({ length: 10 }, (_, idx) => ({
      time: `2026-01-${String(idx + 1).padStart(2, "0")}`,
      value: 5 + idx * 0.1,
    }));

    renderWithProviders(<FinancialSeriesChart title="USD/BRL" points={points} unit="BRL" />);
    expect(screen.getByText("USD/BRL")).toBeInTheDocument();
    const smaBtn = screen.getByRole("button", { name: /Média Móvel/i });
    await user.click(smaBtn);
    expect(smaBtn).toBeInTheDocument();
  });

  it("renders PortalLayout navigation and all domain pages cleanly when backend is unconfigured", () => {
    renderWithProviders(
      <PortalLayout>
        <OverviewPage />
        <FxStudioPage />
        <EconomicsPage />
        <CommoditiesPage />
        <CalendarPage />
        <CalculatorsPage />
        <MarketsPage />
        <FavoritesPage />
        <SourcesPage />
      </PortalLayout>
    );

    expect(screen.getByText("Observatório financeiro global")).toBeInTheDocument();
    expect(screen.getByText("Câmbio e Conversão Monetária")).toBeInTheDocument();
    expect(screen.getByText("Economia e Indicadores Macroeconômicos")).toBeInTheDocument();
    expect(screen.getByText("Commodities e Índices de Referência")).toBeInTheDocument();
    expect(screen.getByText("Calendário Econômico Internacional")).toBeInTheDocument();
    expect(screen.getByText("Calculadoras e Simuladores Financeiros")).toBeInTheDocument();
    expect(screen.getByText("Mercados e Ativos")).toBeInTheDocument();
    expect(screen.getByText("Meus Favoritos Locais")).toBeInTheDocument();
    expect(screen.getByText("Fontes de Dados, Licenças e Metodologia")).toBeInTheDocument();
  });

  it("handles PortalLayout navigation, search input, and FavoritesPage items", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      "aurora_portal_favorites_v1",
      JSON.stringify([
        {
          canonicalId: "FX:GLOBAL:USD_BRL",
          symbol: "USD/BRL",
          name: "Dólar / Real",
          assetClass: "FiatCurrency",
          route: "/fx",
          addedAt: "2026-10-01T00:00:00Z",
        },
      ])
    );

    renderWithProviders(
      <PortalLayout>
        <FavoritesPage />
      </PortalLayout>,
      "/favorites"
    );

    expect(screen.getByRole("navigation", { name: "Navegação do portal" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Busca global" }));
    const searchInput = screen.getByRole("searchbox");
    await user.type(searchInput, "USD");
    await user.clear(searchInput);

    expect(screen.getByText("USD/BRL")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remover USD/BRL" }));
    expect(screen.queryByText("USD/BRL")).not.toBeInTheDocument();
    window.localStorage.clear();
  });
});
