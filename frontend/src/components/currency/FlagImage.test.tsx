import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FlagImage } from "./FlagImage";

vi.mock("@/contexts/useLanguage", () => ({ useLanguage: () => ({ language: "pt-BR", t: (key: string) => key }) }));

describe("FlagImage country presentation", () => {
  it("uses the shared local catalogue and original-proportion presentation without a forced crop", () => {
    const { container } = render(<FlagImage countryCode="NP" original sizeClass="h-6" />);
    const flag = screen.getByRole("img", { name: "NP" });
    expect(flag.getAttribute("src")).not.toMatch(/^https?:/);
    expect(flag).not.toHaveAttribute("width");
    expect(flag).not.toHaveAttribute("height");
    expect(container.firstChild).toHaveClass("observatory-flag", "h-6");
    expect(container.querySelector(".country-flag")).toBeNull();
  });

  it("uses a neutral, accessible fallback for unknown or non-comparable catalogue entries", () => {
    const { rerender } = render(<FlagImage countryCode="AQ" original />);
    expect(screen.getByRole("img", { name: "Bandeira indisponível neste catálogo" })).toHaveTextContent("AQ");
    expect(document.querySelector("img")).toBeNull();
    rerender(<FlagImage countryCode="" original decorative />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(document.querySelector(".observatory-flag-fallback")).toHaveTextContent("—");
  });

  it("decodes a popup preview once, keeps its original aspect ratio and shares the bounded cache", async () => {
    let loads = 0;
    vi.stubGlobal("Image", class {
      decoding = ""; naturalWidth = 3; naturalHeight = 2; onload?: () => void;
      set src(_value: string) { loads++; queueMicrotask(() => this.onload?.()); }
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(callback => callback(new Blob(["preview"], { type: "image/png" })));
    try {
      render(<><FlagImage countryCode="BR" original rasterize /><FlagImage countryCode="BR" original rasterize /></>);
      await waitFor(() => expect(screen.getAllByRole("img").every(img => img.getAttribute("src")?.startsWith("data:image/png"))).toBe(true));
      expect(loads).toBe(1);
      expect(screen.getAllByRole("img")[0]).toHaveStyle({ aspectRatio: "1.5" });
    } finally { vi.restoreAllMocks(); vi.unstubAllGlobals(); }
  });

  it("preserves the existing currency rendering path for other pages", () => {
    render(<FlagImage code="USD" circular />);
    const image = screen.getByRole("img");
    expect(image.getAttribute("src")).toContain("twemoji@14.0.2");
    expect(image).toHaveClass("rounded-full", "object-cover");
  });
});
