import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import NotFound from "@/pages/NotFound";

describe("NotFound", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders 404 message and home link in pt-BR", () => {
    render(
      <LanguageProvider defaultLanguage="pt-BR">
        <NotFound />
      </LanguageProvider>
    );

    expect(screen.getByRole("heading", { name: "404" })).toBeInTheDocument();
    expect(screen.getByText("Página não encontrada.")).toBeInTheDocument();

    const homeLink = screen.getByRole("link", { name: "Voltar para o início" });
    expect(homeLink).toHaveAttribute("href", "/");
  });

  it("renders 404 message and home link in en-US", () => {
    render(
      <LanguageProvider defaultLanguage="en-US">
        <NotFound />
      </LanguageProvider>
    );

    expect(screen.getByText("Page not found.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to home" })
    ).toHaveAttribute("href", "/");
  });
});
