import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Switch } from "wouter";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LanguageToggle } from "@/components/language/LanguageToggle";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Sonner } from "@/components/ui/sonner";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import CalculatorsPage from "@/pages/CalculatorsPage";
import CalendarPage from "@/pages/CalendarPage";
import CommoditiesPage from "@/pages/CommoditiesPage";
import EconomicsPage from "@/pages/EconomicsPage";
import FavoritesPage from "@/pages/FavoritesPage";
import FxStudioPage from "@/pages/FxStudioPage";
import MarketsPage from "@/pages/MarketsPage";
import NotFound from "@/pages/NotFound";
import OverviewPage from "@/pages/OverviewPage";
import SourcesPage from "@/pages/SourcesPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <PortalLayout>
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
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </PortalLayout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider defaultTheme="dark">
          <LanguageProvider defaultLanguage="pt-BR">
            <Sonner />
            <ThemeToggle />
            <LanguageToggle />
            <Router />
          </LanguageProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
