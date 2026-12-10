import { createRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { brazil, usa } from "@/test/observatoryFixtures";
import { CountrySelector } from "./CountrySelector";

describe("searchable local territory selector", () => {
  function mount() {
    const onSelect = vi.fn(), ref = createRef<HTMLButtonElement>();
    render(<LanguageProvider><CountrySelector countries={[brazil, usa]} language="pt-BR" disabled={false} triggerRef={ref} onSelect={onSelect} /></LanguageProvider>);
    return { onSelect, ref };
  }
  it("searches accents or ISO locally, selects using keyboard and restores trigger focus", async () => {
    const user = userEvent.setup(), { onSelect, ref } = mount();
    await user.click(screen.getByRole("combobox", { name: "Explorar país ou território" }));
    const input = screen.getByRole("combobox", { name: "Pesquisar país ou território" });
    expect(input).toHaveFocus();
    await user.type(input, "USA");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith("USA"); expect(ref.current).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
  it("mounts flag images only for observed options and disconnects on dismissal", async () => {
    let notify: IntersectionObserverCallback = () => {};
    const observe = vi.fn(), disconnect = vi.fn();
    vi.stubGlobal("IntersectionObserver", class { constructor(callback: IntersectionObserverCallback) { notify = callback; } observe = observe; disconnect = disconnect; });
    try {
      const user = userEvent.setup(), { ref } = mount();
      await user.click(ref.current!);
      const options = screen.getAllByRole("option");
      expect(options.every(option => !option.querySelector("img"))).toBe(true);
      act(() => notify([{ target: options[0], isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(options[0].querySelector("img")).not.toBeNull();
      expect(options[1].querySelector("img")).toBeNull();
      await user.keyboard("{Escape}");
      expect(disconnect).toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
  it("handles empty results, arrows, Escape and outside dismissal without selecting", async () => {
    const user = userEvent.setup(), { onSelect, ref } = mount();
    await user.click(ref.current!);
    const input = screen.getByRole("combobox", { name: "Pesquisar país ou território" });
    await user.type(input, "inexistente");
    expect(screen.getByRole("status")).toHaveTextContent("Nenhum território");
    await user.keyboard("{ArrowDown}{Enter}{Escape}");
    expect(onSelect).not.toHaveBeenCalled(); expect(ref.current).toHaveFocus();
    fireEvent.keyDown(ref.current!, { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
