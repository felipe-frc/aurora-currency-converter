import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorBoundary from "@/components/ErrorBoundary";

function ThrowingComponent(): React.ReactElement {
  throw new Error("Simulated render failure");
}

describe("ErrorBoundary", () => {
  afterEach(() => {
    document.documentElement.lang = "pt-BR";
    vi.restoreAllMocks();
  });

  it("renders child components normally when no error is thrown", () => {
    render(
      <ErrorBoundary>
        <div>Healthy content</div>
      </ErrorBoundary>
    );

    expect(screen.getByText("Healthy content")).toBeInTheDocument();
  });

  it("renders pt-BR fallback UI when a child throws an error", () => {
    document.documentElement.lang = "pt-BR";
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <ThrowingComponent />
      </ErrorBoundary>
    );

    expect(
      screen.getByRole("heading", { name: "Algo deu errado" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Recarregue a página e tente novamente.")
    ).toBeInTheDocument();
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("renders en-US fallback UI when document language is en-US", () => {
    document.documentElement.lang = "en-US";
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <ThrowingComponent />
      </ErrorBoundary>
    );

    expect(
      screen.getByRole("heading", { name: "Something went wrong" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Reload the page and try again.")
    ).toBeInTheDocument();
  });
});
