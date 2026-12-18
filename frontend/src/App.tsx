import { Suspense, lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Switch } from "wouter";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { LoadingCard } from "@/components/portal/StateCards";
import { Sonner } from "@/components/ui/sonner";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentProvider } from "@/contexts/ConsentContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ConsentControls } from "@/components/privacy/ConsentControls";

const OverviewPage = lazy(() => import("@/pages/OverviewPage"));
const FxStudioPage = lazy(() => import("@/pages/FxStudioPage"));
const EconomicsPage = lazy(() => import("@/pages/EconomicsPage"));
const CommoditiesPage = lazy(() => import("@/pages/CommoditiesPage"));
const CalendarPage = lazy(() => import("@/pages/CalendarPage"));
const CalculatorsPage = lazy(() => import("@/pages/CalculatorsPage"));
const MarketsPage = lazy(() => import("@/pages/MarketsPage"));
const FavoritesPage = lazy(() => import("@/pages/FavoritesPage"));
const SourcesPage = lazy(() => import("@/pages/SourcesPage"));
const PrivacyPage = lazy(() => import("@/pages/PrivacyPage"));
const TermsPage = lazy(() => import("@/pages/TermsPage"));
const NotFound = lazy(() => import("@/pages/NotFound"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 120_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});

function RouteLoadingFallback() {
  return (
    <div className="min-h-[60vh] pt-4">
      <LoadingCard />
    </div>
  );
}

function Router() {
  return (
    <PortalLayout>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Switch>
          <Route path="/" component={OverviewPage} />
          <Route path="/fx" component={FxStudioPage} />
          <Route path="/economics" component={EconomicsPage} />
          <Route path="/commodities" component={CommoditiesPage} />
          <Route path="/calendar" component={CalendarPage} />
          <Route path="/calculators" component={CalculatorsPage} />
          <Route path="/markets" component={MarketsPage} />
          <Route path="/markets/:category" component={MarketsPage} />
          <Route path="/favorites" component={FavoritesPage} />
          <Route path="/sources" component={SourcesPage} />
          <Route path="/privacy" component={PrivacyPage} />
          <Route path="/terms" component={TermsPage} />
          <Route path="/404" component={NotFound} />
          <Route component={NotFound} />
        </Switch>
      </Suspense>
    </PortalLayout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider defaultTheme="dark">
          <LanguageProvider defaultLanguage="pt-BR">
            <ConsentProvider>
              <Sonner />
              <Router />
              <ConsentControls />
            </ConsentProvider>
          </LanguageProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
