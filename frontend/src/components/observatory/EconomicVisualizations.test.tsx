import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { platformApi } from "@/services/platformApi";
import * as api from "@/services/platformApi";
import { brazil, gdp, observation, snapshot, usa } from "@/test/observatoryFixtures";
import { EconomicRanking } from "./EconomicRanking";
import { RegionalDistribution } from "./RegionalDistribution";
import type { ObservatorySnapshot } from "@/types/platform";

vi.mock("@/components/currency/FlagImage", () => ({ FlagImage: ({ countryCode }: { countryCode: string }) => <img alt="" data-country={countryCode} /> }));
function population(): ObservatorySnapshot {
  const definition = { ...gdp, id: "population", unit: "persons", sourceCode: "SP.POP.TOTL", kind: "estimate", namePt: "População", nameEn: "Population" };
  return { ...snapshot, indicator: definition, countries: [brazil, { ...usa, region: "North America" }], values: { BRA: { ...observation, value: "100", unit: "persons", sourceSeries: definition.sourceCode, kind: "estimate" }, USA: { ...observation, value: "300", unit: "persons", sourceSeries: definition.sourceCode, kind: "estimate" } } };
}
function mountDistribution(snapshots: Partial<Record<"gdp" | "population", ObservatorySnapshot>> = { gdp: snapshot, population: population() }, language = "pt-BR") {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RegionalDistribution snapshots={snapshots} language={language} /></QueryClientProvider>);
}

afterEach(() => vi.restoreAllMocks());
describe("modular economic visualizations", () => {
  it("connects Top 10 selection to the existing territory callback and preserves selected positions outside Top 10", async () => {
    const user = userEvent.setup(), onSelect = vi.fn();
    const countries = ["USA", "CHN", "JPN", "DEU", "IND", "GBR", "FRA", "ITA", "CAN", "RUS", "BRA"].map((iso3, index) => ({ ...brazil, iso3, iso2: `${String.fromCharCode(65 + index)}A`, namePt: iso3, nameEn: iso3 }));
    const data = { ...snapshot, countries, values: Object.fromEntries(countries.map((country, index) => [country.iso3, { ...observation, value: String(11 - index) }])) };
    render(<EconomicRanking snapshot={data} selected="BRA" language="pt-BR" onSelect={onSelect} />);
    expect(screen.getAllByRole("button")).toHaveLength(11);
    const selected = screen.getByRole("button", { name: /11 · BRA/ });
    expect(selected).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/11\/11 economias elegíveis/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /1 · USA/ }));
    expect(onSelect).toHaveBeenCalledWith("USA");
    expect(screen.getByText(/empates compartilham posição/)).toBeInTheDocument();
  });

  it("draws negative flows to the left of zero and never uses negative widths", () => {
    const signed = { ...snapshot, indicator: { ...gdp, scale: "linear" as const }, values: { BRA: { ...observation, value: "-10" }, USA: { ...observation, value: "30" } } };
    const { container } = render(<EconomicRanking snapshot={signed} language="en-US" onSelect={vi.fn()} />);
    const row = screen.getByRole("button", { name: /2 · Brazil/ });
    const bar = row.querySelector(".observatory-ranking-bar i:last-child") as HTMLElement;
    const zero = row.querySelector(".observatory-ranking-zero") as HTMLElement;
    expect(zero.style.left).toBe("25%"); expect(bar.style.left).toBe("0%"); expect(bar.style.width).toBe("25%");
    expect(container.querySelectorAll(".observatory-ranking-list button")).toHaveLength(2);
  });

  it("displays unavailable methodology and missing selected-period ranks without fictional positions", () => {
    const { rerender } = render(<EconomicRanking snapshot={{ ...snapshot, indicator: { ...gdp, providerSlug: "bis-data" } }} language="en-US" onSelect={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Ranking unavailable");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(<EconomicRanking snapshot={snapshot} selected="CHN" language="en-US" onSelect={vi.fn()} />);
    expect(screen.getByText(/selected economy has no comparable observation/)).toBeInTheDocument();
  });

  it("synchronizes donut segments and legend through mouse, keyboard and touch without network calls", async () => {
    const fetchSnapshot = vi.spyOn(platformApi, "getObservatorySnapshot");
    const user = userEvent.setup(), { container } = mountDistribution();
    await user.click(screen.getByRole("button", { name: "População" }));
    expect(screen.getByText("Total da amostra")).toBeInTheDocument();
    expect(container.querySelector(".observatory-donut-total strong")).toHaveAttribute("title", "400");
    const segments = [...container.querySelectorAll<SVGCircleElement>(".observatory-donut-segment")];
    const legends = [...container.querySelectorAll<HTMLButtonElement>(".observatory-region-legend button")];
    expect(segments).toHaveLength(2);
    await user.hover(legends[0]);
    expect(segments[0]).toHaveAttribute("data-active", "true");
    expect(segments[1]).toHaveAttribute("data-muted", "true");
    await user.unhover(legends[0]);
    expect(segments[1]).toHaveAttribute("data-muted", "false");
    await user.tab();
    await user.tab();
    await waitFor(() => expect(legends[1]).toHaveAttribute("data-active", "true"));
    await user.keyboard("{Escape}");
    expect(legends[1]).toHaveAttribute("data-active", "false");
    fireEvent.pointerEnter(segments[0], { pointerType: "touch" });
    fireEvent.click(segments[0]);
    expect(legends[0]).toHaveAttribute("data-active", "true");
    expect(screen.getByText(/não representa o total mundial integral/)).toBeInTheDocument();
    expect(fetchSnapshot).not.toHaveBeenCalled();
  });

  it("reuses the existing snapshot query for population only when mounted and requested, preserving cancellation", async () => {
    vi.spyOn(api, "isPlatformBackendConfigured").mockReturnValue(true);
    let signal: AbortSignal | undefined;
    const getSnapshot = vi.spyOn(platformApi, "getObservatorySnapshot").mockImplementation((_id, requestSignal) => { signal = requestSignal; return new Promise(() => {}); });
    const user = userEvent.setup(), view = mountDistribution({ gdp: snapshot }, "en-US");
    expect(getSnapshot).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Population" }));
    await waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(1));
    expect(getSnapshot).toHaveBeenCalledWith("population", expect.any(AbortSignal));
    expect(screen.getByRole("status")).toHaveTextContent("Loading a verifiable sample");
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("does not draw zero or negative sample totals as a fictional ring", () => {
    const data = { ...snapshot, values: { BRA: { ...observation, value: "0" }, USA: { ...observation, value: "0" } } };
    const { container } = mountDistribution({ gdp: data });
    expect(screen.getByRole("status")).toHaveTextContent("Distribuição indisponível");
    expect(container.querySelector("circle")).toBeNull();
    expect(within(screen.getByRole("region")).queryByText("Total da amostra")).not.toBeInTheDocument();
  });

  it("distinguishes snapshot failure from insufficient coverage and recovers with the same query", async () => {
    vi.spyOn(api, "isPlatformBackendConfigured").mockReturnValue(true);
    const getSnapshot = vi.spyOn(platformApi, "getObservatorySnapshot").mockRejectedValueOnce(new Error("Snapshot unavailable")).mockResolvedValue(population());
    const user = userEvent.setup();
    mountDistribution({ gdp: snapshot });
    await user.click(screen.getByRole("button", { name: "População" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("falha ao carregar o snapshot"));
    expect(screen.queryByText("Total da amostra")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(document.querySelector(".observatory-donut-total strong")).toHaveAttribute("title", "400"));
    expect(getSnapshot).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "PIB nominal" }));
    await user.click(screen.getByRole("button", { name: "População" }));
    expect(getSnapshot).toHaveBeenCalledTimes(2);
  });
});
