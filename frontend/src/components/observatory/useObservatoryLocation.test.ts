import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { geography } from "@/test/observatoryFixtures";
import { useObservatoryLocation } from "./useObservatoryLocation";

describe("voluntary one-shot geolocation lifecycle", () => {
  let success: PositionCallback, failure: PositionErrorCallback;
  const get = vi.fn((ok: PositionCallback, fail?: PositionErrorCallback | null) => { success = ok; failure = fail!; });
  const position = (latitude = -14.8, longitude = -47.8, accuracy = 10) => ({ coords: { latitude, longitude, accuracy } }) as GeolocationPosition;
  beforeEach(() => { get.mockClear(); vi.stubGlobal("isSecureContext", true); vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: get } }); });
  afterEach(() => vi.unstubAllGlobals());
  it("requests only after a click, resolves the local geometry and discards obsolete callbacks", () => {
    const selected = vi.fn();
    const hook = renderHook(() => useObservatoryLocation(geography.features, selected, "pt-BR"));
    expect(get).not.toHaveBeenCalled();
    act(() => hook.result.current.locate());
    expect(get).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 });
    expect(hook.result.current.status).toBe("locating");
    act(() => success(position()));
    expect(selected).toHaveBeenCalledWith("BRA", { lat: -14.8, lng: -47.8 });
    expect(hook.result.current.status).toBe("located");
    act(() => hook.result.current.locate());
    act(() => hook.result.current.cancel());
    act(() => success(position()));
    expect(selected).toHaveBeenCalledTimes(1);
    expect(hook.result.current.status).toBe("idle");
    act(() => hook.result.current.locate()); hook.unmount();
    act(() => success(position())); expect(selected).toHaveBeenCalledTimes(1);
  });
  it("preserves manual selection on denial, timeout, unavailable location and uncertain territory", () => {
    const selected = vi.fn(), hook = renderHook(() => useObservatoryLocation(geography.features, selected, "en-US"));
    for (const [code, status] of [[1, "denied"], [2, "unavailable"], [3, "timeout"]] as const) {
      act(() => hook.result.current.locate());
      act(() => failure({ code } as GeolocationPositionError));
      expect(hook.result.current.status).toBe(status);
      expect(hook.result.current.message).toContain("Location");
    }
    act(() => hook.result.current.locate()); act(() => success(position(0, 0)));
    expect(hook.result.current.status).toBe("unmatched");
    act(() => hook.result.current.locate()); act(() => success(position(-14.8, -47.8, 300000)));
    expect(hook.result.current.status).toBe("unmatched"); expect(selected).not.toHaveBeenCalled();
  });
  it("handles insecure, unsupported, unavailable geometry and synchronous browser failures", () => {
    const hook = renderHook(() => useObservatoryLocation(undefined, vi.fn(), "pt-BR"));
    vi.stubGlobal("isSecureContext", false); act(() => hook.result.current.locate()); expect(hook.result.current.status).toBe("insecure");
    vi.stubGlobal("isSecureContext", true); vi.stubGlobal("navigator", {}); act(() => hook.result.current.locate()); expect(hook.result.current.status).toBe("unsupported");
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: get } });
    act(() => hook.result.current.locate()); act(() => success(position())); expect(hook.result.current.status).toBe("unmatched");
    get.mockImplementationOnce(() => { throw new Error("Browser failure"); });
    act(() => hook.result.current.locate()); expect(hook.result.current.status).toBe("unavailable");
  });
  it("keeps same-origin geolocation permitted and remote API CSP configurable in deployment headers", () => {
    const nginxConf = readFileSync(resolve(process.cwd(), "nginx.conf"), "utf8");
    const vercelJson = readFileSync(resolve(process.cwd(), "../vercel.json"), "utf8");
    const dockerfile = readFileSync(resolve(process.cwd(), "Dockerfile"), "utf8");

    expect(nginxConf).not.toContain("geolocation=()");
    expect(nginxConf).toContain("geolocation=(self)");
    expect(vercelJson).not.toContain("geolocation=()");
    expect(vercelJson).toContain("geolocation=(self)");
    expect(dockerfile).toContain("VITE_PLATFORM_API_URL");
    expect(dockerfile).toContain("/etc/nginx/conf.d/default.conf");
  });
});
