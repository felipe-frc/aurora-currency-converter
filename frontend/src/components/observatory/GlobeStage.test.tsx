import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { geography, snapshot } from "@/test/observatoryFixtures";
import { GlobeStage, type GlobeHandle } from "./GlobeStage";

const mock = vi.hoisted(() => ({ instances: [] as Record<string, unknown>[], resizes: [] as ResizeObserverCallback[], fail: false }));
vi.mock("globe.gl", () => ({ default: class {
  constructor(element: HTMLElement) {
    if (mock.fail) throw new Error("WebGL unavailable");
    const callbacks: Record<string, unknown> = {};
    const canvas = document.createElement("canvas"); element.append(canvas);
    const control = { autoRotate: true, autoRotateSpeed: 0, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const renderer = { info: { render: { calls: 3 } }, domElement: canvas, setPixelRatio: vi.fn(), dispose: vi.fn(), forceContextLoss: vi.fn() };
    const scene = { traverse: vi.fn() };
    const view = { lat: 12, lng: -67, altitude: 2 };
    const instance = new Proxy({} as Record<string, unknown>, { get(_, name: string) {
      if (name === "controls") return () => control;
      if (name === "renderer") return () => renderer;
      if (name === "scene") return () => scene;
      if (name === "camera") return () => ({ position: { x: 0, y: 0, z: 300 } });
      if (name === "getScreenCoords") return () => ({ x: 400, y: 300 });
      if (name === "getCoords") return () => ({ x: 0, y: 0, z: 100 });
      if (name === "pointOfView") return (next?: object) => { if (!next) return view; Object.assign(view, next); return instance; };
      return (...args: unknown[]) => { callbacks[name] = args[0]; return instance; };
    } });
    mock.instances.push({ callbacks, canvas, control, renderer, scene, instance, view });
    return instance;
  }
} }));

describe("Globe.GL integration and geographical recovery", () => {
  beforeEach(() => {
    mock.instances.length = 0; mock.resizes.length = 0; mock.fail = false;
    vi.stubGlobal("ResizeObserver", class { constructor(callback: ResizeObserverCallback) { mock.resizes.push(callback); } observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn(); });
    vi.stubGlobal("IntersectionObserver", class { observe = vi.fn(); disconnect = vi.fn(); });
  });
  afterEach(() => vi.unstubAllGlobals());
  function props() { return { geography, snapshot, language: "pt-BR", rotating: true, showCentres: false, reducedMotion: false, onSelect: vi.fn(), leaderRef: createRef<SVGPathElement>() }; }
  it("reuses one renderer on layer, country, language and control updates; hover uses memory; unmount disposes GPU resources", async () => {
    const p = props(), handle = createRef<GlobeHandle>();
    const result = render(<GlobeStage {...p} ref={handle} />);
    await waitFor(() => expect(mock.instances).toHaveLength(1));
    const first = mock.instances[0];
    const callbacks = first.callbacks as Record<string, (...args: unknown[]) => unknown>;
    expect(callbacks.polygonCapColor(geography.features[0])).toBe("rgba(73,53,22,0.34)");
    expect(callbacks.polygonSideColor()).toBe("rgba(226,175,81,0.25)");
    expect(first.callbacks).toHaveProperty("enablePointerInteraction", false);
    expect(callbacks.pointColor(geography.centres[0])).toBe("#76b4ff");
    expect(callbacks.pointColor(geography.countries[0])).toBe("#ffda86");
    expect(first.callbacks).toHaveProperty("pointAltitude", .011);
    expect(callbacks.pointLabel()).toBe("");
    expect(callbacks.polygonLabel()).toBe("");
    fireEvent.pointerMove(screen.getByTestId("observatory-globe"), { clientX: 100, clientY: 100 });
    expect(first.callbacks).toHaveProperty("enablePointerInteraction", true);
    act(() => callbacks.onPointHover(geography.centres[0]));
    expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent("B3");
    act(() => callbacks.onPolygonHover(geography.features[0]));
    const tooltip = screen.getByRole("tooltip", { hidden: true });
    expect(tooltip).toHaveTextContent("Brasil"); expect(tooltip).toHaveTextContent("Banco Mundial");
    expect(tooltip.querySelector("img")?.src).toMatch(/data:|\/src\/assets/);
    act(() => { callbacks.onPolygonHover(geography.features[0]); });
    expect(callbacks.polygonAltitude(geography.features[0])).toBe(.007);
    expect(callbacks.polygonStrokeColor(geography.features[0])).toBe("#ffe49b");
    fireEvent.pointerLeave(screen.getByTestId("observatory-globe"));
    expect(first.callbacks).toHaveProperty("enablePointerInteraction", false);
    expect((first.control as { autoRotate: boolean }).autoRotate).toBe(true);
    expect(document.querySelector(".observatory-tooltip-layer")).toHaveAttribute("hidden");
    fireEvent.pointerDown(screen.getByTestId("observatory-globe"), { clientX: 120, clientY: 120, pointerType: "touch" });
    expect(document.querySelector(".observatory-tooltip-layer")).not.toHaveAttribute("hidden");
    expect((first.control as { autoRotate: boolean }).autoRotate).toBe(false);
    act(() => { callbacks.onPolygonClick(geography.features[0]); callbacks.onPointClick(geography.centres[0]); });
    expect(p.onSelect).toHaveBeenCalledWith("BRA");
    act(() => { callbacks.onPolygonHover(null); handle.current?.zoom(.85); handle.current?.reset(); });
    fireEvent.keyDown(first.canvas as HTMLCanvasElement, { key: "ArrowLeft" });
    fireEvent.keyDown(first.canvas as HTMLCanvasElement, { key: "ArrowUp" });
    fireEvent.keyDown(first.canvas as HTMLCanvasElement, { key: "ArrowDown" });
    fireEvent.keyDown(first.canvas as HTMLCanvasElement, { key: "ArrowRight" });
    result.rerender(<GlobeStage {...p} selected="USA" language="en-US" showCentres reducedMotion rotating={false} ref={handle} />);
    expect(mock.instances).toHaveLength(1);
    expect(callbacks.polygonAltitude(geography.features[1])).toBe(.009);
    expect(callbacks.polygonAltitude(geography.features[0])).toBe(.004);
    act(() => callbacks.onPolygonHover(geography.features[1]));
    expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent("United States");
    result.rerender(<GlobeStage {...p} snapshot={undefined} language="en-US" ref={handle} />);
    act(() => callbacks.onPolygonHover(geography.features[0]));
    expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent("Loading observations");
    act(() => callbacks.onPolygonHover({ properties: { iso3: "NONE" } }));
    expect(screen.getByRole("tooltip", { hidden: true })).toHaveTextContent("");
    fireEvent.pointerLeave(screen.getByTestId("observatory-globe"));
    expect(document.querySelector(".observatory-tooltip-layer")).toHaveAttribute("hidden");
    result.unmount();
    expect(document.querySelector(".observatory-tooltip-layer")).toBeNull();
    expect((first.renderer as { dispose: ReturnType<typeof vi.fn> }).dispose).toHaveBeenCalledOnce();
    expect((first.renderer as { forceContextLoss: ReturnType<typeof vi.fn> }).forceContextLoss).toHaveBeenCalledOnce();
    expect((first.control as { removeEventListener: ReturnType<typeof vi.fn> }).removeEventListener).toHaveBeenCalled();
  });
  it("releases secondary work only after the first native frame and not on later frames", async () => {
    const onReady = vi.fn(), p = props();
    const result = render(<GlobeStage {...p} onReady={onReady} />);
    await waitFor(() => expect(mock.instances).toHaveLength(1));
    expect(onReady).not.toHaveBeenCalled();
    const scene = mock.instances[0].scene as { onAfterRender: () => void };
    await act(async () => { scene.onAfterRender(); scene.onAfterRender(); });
    await waitFor(() => expect(onReady).toHaveBeenCalledOnce());
    expect(screen.getByTestId("observatory-globe")).toHaveAttribute("data-ready", "true");
    result.unmount();
  });
  it("releases a full-navigation context once and rebuilds after a cached-page restoration", async () => {
    const result = render(<GlobeStage {...props()} />);
    await waitFor(() => expect(mock.instances).toHaveLength(1));
    const first = mock.instances[0].renderer as { dispose: ReturnType<typeof vi.fn> };
    fireEvent(window, new Event("pagehide")); fireEvent(window, new Event("pagehide"));
    expect(first.dispose).toHaveBeenCalledOnce();
    const restore = new Event("pageshow"); Object.defineProperty(restore, "persisted", { value: true });
    fireEvent(window, restore);
    await waitFor(() => expect(mock.instances).toHaveLength(2));
    result.unmount();
    expect(first.dispose).toHaveBeenCalledOnce();
    expect((mock.instances[1].renderer as { dispose: ReturnType<typeof vi.fn> }).dispose).toHaveBeenCalledOnce();
  });
  it("recovers from context loss into actual geographic paths with mouse and keyboard country selection", async () => {
    const p = props(); render(<GlobeStage {...p} />);
    await waitFor(() => expect(mock.instances).toHaveLength(1));
    fireEvent(mock.instances[0].canvas as HTMLCanvasElement, new Event("webglcontextlost", { cancelable: true }));
    const country = await screen.findByRole("button", { name: "Brasil" });
    expect(country).toHaveAttribute("d", expect.stringContaining("M132.000,105.000"));
    fireEvent.click(country); fireEvent.keyDown(country, { key: "Enter" }); fireEvent.keyDown(country, { key: " " });
    expect(p.onSelect).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "Tentar 3D novamente" }));
    await waitFor(() => expect(mock.instances).toHaveLength(2));
  });
  it("ignores queued projections after the selected globe host is detached during fallback", async () => {
    const p = props();
    const result = render(<div className="observatory-workspace"><svg><path ref={p.leaderRef} /></svg><GlobeStage {...p} selected="BRA" /></div>);
    await waitFor(() => expect(mock.instances).toHaveLength(1));
    const control = mock.instances[0].control as { addEventListener: ReturnType<typeof vi.fn> };
    const change = control.addEventListener.mock.calls.find(call => call[0] === "change")![1] as () => void;
    const stage = screen.getByTestId("observatory-globe"), parent = stage.parentElement!;
    const parking = document.createElement("div"); parking.append(stage);
    expect(() => change()).not.toThrow();
    expect(p.leaderRef.current!.ownerSVGElement).toHaveStyle({ opacity: "0" });
    parent.append(stage); result.unmount();
    expect(() => change()).not.toThrow();
  });
  it("finishes the selected or global camera flight across resizing and preserves an explicit manual zoom", async () => {
    const p = props(), handle = createRef<GlobeHandle>(); let width = 800, height = 600;
    const result = render(<GlobeStage {...p} ref={handle} />);
    const stage = screen.getByTestId("observatory-globe");
    Object.defineProperties(stage, { clientWidth: { get: () => width }, clientHeight: { get: () => height } });
    await waitFor(() => expect(mock.instances).toHaveLength(1));
    const view = mock.instances[0].view as { lat: number; lng: number; altitude: number };
    const resize = () => mock.resizes[0]([], {} as ResizeObserver);
    result.rerender(<GlobeStage {...p} selected="BRA" ref={handle} />);
    Object.assign(view, { lat: 5, lng: -30 }); width = 420;
    act(resize); expect(view).toMatchObject({ lat: -15, lng: -48 });
    act(() => handle.current!.reset()); Object.assign(view, { lat: 0, lng: -40 }); width = 800;
    act(resize); expect(view).toMatchObject({ lat: 12, lng: -67 });
    act(() => handle.current!.reset()); Object.assign(view, { lat: 0, lng: -40 });
    act(() => handle.current!.zoom(.85)); width = 420;
    act(resize); expect(view).toMatchObject({ lat: 0, lng: -40 });
    height = 1800; act(resize); act(() => handle.current!.reset());
    expect(view.altitude).toBeGreaterThan(5.5);
    expect((mock.instances[0].control as { maxDistance: number }).maxDistance).toBeGreaterThan(100 * (1 + view.altitude));
    const fitted = view.altitude; act(() => handle.current!.zoom(1.15));
    expect(view.altitude).toBeGreaterThan(fitted);
  });
  it("falls back when WebGL construction fails and renders real MultiPolygon geometry", async () => {
    mock.fail = true;
    const p = props();
    const feature = geography.features[0];
    render(<GlobeStage {...p} language="en-US" geography={{ ...geography, features: [{ ...feature, geometry: { type: "MultiPolygon", coordinates: [feature.geometry.coordinates as number[][][]] } }] }} />);
    await screen.findByText("Geographical compatibility mode");
    expect(screen.getByRole("button", { name: "Brazil" })).toHaveAttribute("d", expect.stringContaining("Z"));
  });
  it("suspends the existing renderer for world analysis and resumes without rebuilding it", async () => {
    const p = props(), result = render(<GlobeStage {...p} active={false} />);
    await waitFor(() => expect(mock.instances).toHaveLength(1));
    const stage = screen.getByTestId("observatory-globe");
    expect(stage).toHaveAttribute("data-rendering", "false");
    result.rerender(<GlobeStage {...p} active />);
    expect(stage).toHaveAttribute("data-rendering", "true");
    expect(mock.instances).toHaveLength(1);
  });

});
