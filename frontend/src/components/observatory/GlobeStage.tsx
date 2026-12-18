import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
import Globe, { type GlobeInstance } from "globe.gl";
import { AmbientLight, Color, Mesh, NoToneMapping, PerspectiveCamera, SRGBColorSpace, Texture } from "three";
import type { CountryFeature, ObservatoryCountry, ObservatoryGeography, ObservatorySnapshot } from "@/types/platform";
import { countryFlagUrl } from "@/data/flags";
import { earthMaterial } from "./earthMaterial";
import { countryBand, countryColor, countryName, countryStroke, indicatorName, observatoryPeriod, observatoryProvider, observatoryUnit, observatoryValue } from "./observatoryFormat";
import type { GeographicPoint } from "./observatoryGeography";
import { fitClippingPlanes, initialTerritories, prepareTerritorialRendering, TERRITORY_ALTITUDES } from "./observatoryRendering";
import { compareSnapshot } from "./observatoryComparisons";

export interface GlobeHandle { zoom: (factor: number) => void; reset: () => void }
interface GlobeProps {
  geography: ObservatoryGeography; snapshot?: ObservatorySnapshot; language: string; selected?: string; location?: GeographicPoint;
  active?: boolean; rotating: boolean; showCentres: boolean; reducedMotion: boolean; activeBand?: number; onSelect: (iso3: string) => void;
  onReady?: () => void; leaderRef: RefObject<SVGPathElement | null>;
}
// Catalogue coordinates are point targets, never substitute country polygons.
const smallTerritories = new Set("BLZ GTM HND SLV NIC CRI PAN LUX AND LIE MCO SGP MDV BTN TLS TTO CYP BRN MNE MKD KOS QAT LBN SWZ ISR JAM".split(" "));
let presented = false;
function altitude(width: number, height: number, fov: number) {
  const halfFov = Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1, Math.max(width, 1) / Math.max(height, 1)));
  // Include the atmosphere and a breathing margin in the sphere's perspective fit.
  return 1.1 / Math.sin(halfFov) - 1;
}
function mapPath(feature: CountryFeature): string {
  const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates as number[][][]] : feature.geometry.coordinates as number[][][][];
  return polygons.map(polygon => polygon.map(ring => ring.map(([lng, lat], index) => `${index ? "L" : "M"}${(lng + 180).toFixed(3)},${(90 - lat).toFixed(3)}`).join(" ") + "Z").join(" ")).join(" ");
}

export const GlobeStage = forwardRef<GlobeHandle, GlobeProps>(function GlobeStage(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const globe = useRef<GlobeInstance | null>(null);
  const latest = useRef(props);
  const projectionPending = useRef(true);
  const focusView = useRef<(iso3?: string, animate?: boolean) => void>(() => {});
  const focusTarget = useRef<{ lat: number; lng: number; zoomRatio: number; until: number } | null>(null);
  const maximumAltitude = useRef(5.5);
  const [compatibility, setCompatibility] = useState(false);
  const [retry, setRetry] = useState(0);
  useImperativeHandle(ref, () => ({
    zoom(factor) {
      focusTarget.current = null;
      const g = globe.current;
      if (g) g.pointOfView({ altitude: Math.max(0.65, Math.min(maximumAltitude.current, g.pointOfView().altitude * factor)) }, latest.current.reducedMotion ? 0 : 300);
    },
    reset() { focusView.current(); },
  }), []);
  useEffect(() => { latest.current = props; }, [props]);
  useEffect(() => { if (compatibility) latest.current.onReady?.(); }, [compatibility]);

  useEffect(() => {
    const element = host.current;
    if (!element || compatibility) return;
    delete element.dataset.ready; delete element.dataset.complete;
    let cancelled = false, disposed = false;
    let dispose = () => {};
    const pageHide = () => dispose();
    const pageShow = (event: PageTransitionEvent) => { if (event.persisted && disposed) setRetry(value => value + 1); };
    // Errors become an asynchronous compatibility state; no unsupported renderer blocks the page.
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const width = element.clientWidth, height = element.clientHeight;
      // Build the facing hemisphere first; rear geometry joins the same native
      // data digest after its first paint, preserving the existing meshes.
      const countries = new Map(props.geography.countries.map(c => [c.iso3, c]));
      const target = countries.get(latest.current.selected ?? "");
      const g = new Globe(element, { animateIn: false, rendererConfig: { antialias: true, alpha: true, powerPreference: "high-performance" } });
      const initialCamera = g.camera();
      const initialFov = initialCamera instanceof PerspectiveCamera ? initialCamera.getEffectiveFOV() : 50;
      const { all, facing } = initialTerritories(props.geography.features,
        latest.current.location?.lat ?? target?.lat ?? 12, latest.current.location?.lng ?? target?.lng ?? -67,
        1 / (1 + altitude(width, height, initialFov)) - 0.12);
      let expectedPolygons = facing.length, complete = facing.length === all.length;
      let geometryIdle: number | undefined;
      const markers = props.geography.countries.filter(c => !c.hasGeometry || smallTerritories.has(c.iso3));
      const tint = new Color();
      const translucent = (color: string, alpha: number) => tint.set(color).getStyle().replace("rgb(", "rgba(").replace(")", "," + alpha + ")");
      const capColor = (f: object) => {
        const iso = (f as CountryFeature).properties.iso3, current = latest.current;
        if (iso === current.selected) return "rgba(19,78,206,0.54)";
        if (iso === "ATA") return "rgba(196,215,223,0.24)"; // Land ice geography; never an economic value.
        const band = countryBand(current.snapshot, iso);
        const opacity = band < 0 ? .13 : current.activeBand === undefined ? .34 : band === current.activeBand ? .63 : .05;
        return translucent(countryColor(current.snapshot, iso), opacity);
      };
      globe.current = g;
      // Country caps use Globe.GL's unlit material: keep the data scale in sRGB.
      g.renderer().outputColorSpace = SRGBColorSpace; g.renderer().toneMapping = NoToneMapping;
      const destroyRenderer = () => {
        const renderer = g.renderer(); g.pauseAnimation(); g._destructor(); renderer.dispose(); renderer.forceContextLoss();
        globe.current = null; element.replaceChildren();
        if (latest.current.leaderRef.current?.ownerSVGElement) latest.current.leaderRef.current.ownerSVGElement.style.opacity = "0";
        focusView.current = () => {}; focusTarget.current = null;
      };
      dispose = destroyRenderer;
      const material = earthMaterial(g.renderer(), element);
      g.width(width).height(height).backgroundColor("#00000000").globeMaterial(material)
        .enablePointerInteraction(false)
        .showAtmosphere(true).atmosphereColor("#479cff").atmosphereAltitude(0.044)
        .globeCurvatureResolution(2).polygonCapCurvatureResolution(width < 768 ? 3.5 : 2)
        .lights([new AmbientLight(0xffffff, Math.PI)])
        .polygonsData(facing).polygonGeoJsonGeometry("geometry")
        .polygonCapColor(capColor)
        .polygonSideColor(() => "rgba(226,175,81,0.25)")
        .polygonAltitude(() => TERRITORY_ALTITUDES.base).polygonsTransitionDuration(latest.current.reducedMotion ? 0 : 350)
        .pointsData([]).pointColor(item => "exchange" in item ? "#76b4ff" : "#ffda86").pointRadius(item => "exchange" in item ? .36 : .19).pointAltitude(TERRITORY_ALTITUDES.selected + 0.002).pointResolution(10)
        .pointLat("lat").pointLng("lng")
        .pointLabel(() => "").polygonLabel(() => "")
        .onPointClick(point => latest.current.onSelect((point as { iso3: string }).iso3));
      const tooltip = (feature: object) => {
        const iso = (feature as CountryFeature).properties.iso3, country = countries.get(iso), current = latest.current;
        const node = document.createElement("div"); node.className = "observatory-tooltip";
        if (!country) return node;
        const title = document.createElement("strong"); title.textContent = countryName(country, current.language);
        const flag = countryFlagUrl(country.iso2), flagNode = document.createElement("span");
        flagNode.className = "observatory-flag";
        if (flag) { const image = document.createElement("img"); image.src = flag; image.alt = ""; image.addEventListener("load", () => positionTooltip(), { once: true }); flagNode.append(image); }
        else { flagNode.classList.add("observatory-flag-fallback"); flagNode.textContent = country.iso2 || "—"; }
        title.prepend(flagNode);
        const metric = document.createElement("span"); metric.textContent = current.snapshot ? indicatorName(current.snapshot.indicator, current.language) : "";
        const value = current.snapshot?.values[iso];
        const amount = document.createElement("p"); amount.textContent = !current.snapshot ? current.language === "pt-BR" ? "Carregando observações…" : "Loading observations…" : observatoryValue(value, current.language);
        if (value && value.unit !== "USD" && value.unit !== "%") amount.append(` · ${observatoryUnit(value.unit, current.language).replace(/^(USD|%)\s+/, "")}`);
        if (value) amount.append(` · ${observatoryPeriod(value.period, current.language)}`);
        const comparison = current.snapshot && compareSnapshot(current.snapshot), rank = comparison?.positions.get(iso);
        const position = document.createElement("small");
        if (rank && comparison) position.textContent = current.language === "pt-BR" ? `${rank}º de ${comparison.rows.length} economias${comparison.period === value?.period ? "" : ` · ${comparison.period}`}` : `Rank ${rank} of ${comparison.rows.length} economies${comparison.period === value?.period ? "" : ` · ${comparison.period}`}`;
        const source = document.createElement("small"); source.textContent = value ? observatoryProvider(value.provider, current.language) : current.language === "pt-BR" ? "Sem observação disponível" : "No observation available";
        const hint = document.createElement("span"); hint.textContent = current.language === "pt-BR" ? "Clique para explorar" : "Click to explore";
        node.append(title, metric, amount); if (rank) node.append(position); if (value) node.append(source); node.append(hint); return node;
      };
      // The native DOM sanitizer wraps labels in a nested BODY (inheriting 100vh).
      // Replace that presentation with one safe top-layer tooltip, outside canvas clipping.
      const tooltipLayer = document.createElement("div");
      tooltipLayer.className = "observatory-tooltip-layer"; tooltipLayer.setAttribute("role", "tooltip");
      tooltipLayer.setAttribute("popover", "manual"); tooltipLayer.hidden = true; document.body.append(tooltipLayer);
      let pointerInside = false, pointerX = 0, pointerY = 0, activeTooltip: object | null = null, pointTooltip = false;
      const hideTooltip = () => { tooltipLayer.hidePopover?.(); tooltipLayer.hidden = true; };
      const positionTooltip = () => {
        if (tooltipLayer.hidden) return;
        const box = tooltipLayer.getBoundingClientRect(), width = window.innerWidth, height = window.innerHeight;
        const left = pointerX + 16 + box.width <= width - 12 ? pointerX + 16 : pointerX - box.width - 16;
        const top = pointerY + 16 + box.height <= height - 12 ? pointerY + 16 : pointerY - box.height - 16;
        tooltipLayer.style.left = `${Math.max(12, Math.min(width - box.width - 12, left))}px`;
        tooltipLayer.style.top = `${Math.max(12, Math.min(height - box.height - 12, top))}px`;
      };
      const showTooltip = (item: object | null, isPoint = false) => {
        activeTooltip = item; pointTooltip = isPoint;
        if (cancelled || !element.isConnected || !item || !pointerInside) { hideTooltip(); return; }
        const marker = isPoint && !("exchange" in item);
        const node = marker ? tooltip({ properties: item }) : isPoint ? document.createElement("div") : tooltip(item);
        if (isPoint && !marker) { const centre = item as { exchange: string; city: string }; node.className = "observatory-tooltip"; node.textContent = `${centre.exchange} · ${centre.city}`; }
        tooltipLayer.replaceChildren(node); tooltipLayer.hidden = false; tooltipLayer.showPopover?.(); positionTooltip();
      };
      let hovered: string | undefined;
      const highlight = () => {
        g.polygonCapColor(capColor).polygonAltitude(f => { const iso = (f as CountryFeature).properties.iso3; return iso === latest.current.selected ? TERRITORY_ALTITUDES.selected : iso === hovered ? TERRITORY_ALTITUDES.hover : TERRITORY_ALTITUDES.base; })
          .polygonStrokeColor(f => { const iso = (f as CountryFeature).properties.iso3; return iso === latest.current.selected || iso === hovered ? "#ffe49b" : countryStroke(latest.current.snapshot, iso); });
      };
      const control = g.controls(); control.autoRotateSpeed = 0.57; control.enablePan = false;
      control.enableDamping = true; control.dampingFactor = 0.08;
      const cancelFocus = () => { focusTarget.current = null; };
      control.addEventListener("start", cancelFocus);
      const pointerMove = (event: PointerEvent) => {
        if (!pointerInside) g.enablePointerInteraction(true);
        pointerInside = true; pointerX = event.clientX; pointerY = event.clientY;
        if (tooltipLayer.hidden && activeTooltip) {
          hovered = pointTooltip ? undefined : (activeTooltip as CountryFeature).properties.iso3;
          control.autoRotate = !hovered && !latest.current.selected && latest.current.rotating && !latest.current.reducedMotion;
          showTooltip(activeTooltip, pointTooltip); highlight();
        } else positionTooltip();
      };
      const pointerLeave = () => {
        g.enablePointerInteraction(false);
        pointerInside = false; hovered = undefined; hideTooltip(); highlight();
        control.autoRotate = !latest.current.selected && latest.current.rotating && !latest.current.reducedMotion;
      };
      element.addEventListener("pointermove", pointerMove, true); element.addEventListener("pointerdown", pointerMove, true); element.addEventListener("pointerleave", pointerLeave);
      window.addEventListener("scroll", hideTooltip, true); window.addEventListener("resize", hideTooltip);
      g.onPointHover(point => { if (point) showTooltip(point, true); else if (pointTooltip) showTooltip(null); }).onPolygonHover(f => {
        hovered = pointerInside && f ? (f as CountryFeature).properties.iso3 : undefined;
        control.autoRotate = !hovered && !latest.current.selected && latest.current.rotating && !latest.current.reducedMotion;
        if (f) showTooltip(f); else if (!pointTooltip) showTooltip(null);
        highlight();
      }).onPolygonClick(f => latest.current.onSelect((f as CountryFeature).properties.iso3));
      const camera = g.camera();
      const fov = camera instanceof PerspectiveCamera ? camera.getEffectiveFOV() : 50;
      const surface = g.getCoords(0, 0, 0), radius = Math.hypot(surface.x, surface.y, surface.z);
      control.minDistance = radius * 1.65;
      const fitViewport = (viewWidth: number, viewHeight: number) => {
        const fitted = altitude(viewWidth, viewHeight, fov);
        maximumAltitude.current = Math.max(5.5, fitted * 1.8);
        control.maxDistance = radius * (1 + maximumAltitude.current);
        if (camera instanceof PerspectiveCamera) fitClippingPlanes(camera, radius, maximumAltitude.current);
        return fitted;
      };
      let lastWidth = width, lastHeight = height;
      focusView.current = (iso3, animate = true) => {
        lastWidth = element.clientWidth; lastHeight = element.clientHeight;
        g.width(lastWidth).height(lastHeight);
        const country = countries.get(iso3 ?? "");
        const fitted = fitViewport(lastWidth, lastHeight);
        const location = iso3 ? latest.current.location : undefined;
        const duration = animate && !latest.current.reducedMotion ? 900 : 0;
        const small = country && (!country.hasGeometry || smallTerritories.has(country.iso3));
        const target = { lat: location?.lat ?? country?.lat ?? 12, lng: location?.lng ?? country?.lng ?? -67, zoomRatio: small ? .32 : iso3 ? .89 : 1, until: performance.now() + duration };
        focusTarget.current = target;
        g.pointOfView({ lat: target.lat, lng: target.lng, altitude: Math.max(0.65, fitted * target.zoomRatio) }, duration);
      };
      focusView.current(latest.current.selected, false);
      const restoreTerritorialRendering = camera instanceof PerspectiveCamera ? prepareTerritorialRendering(g.scene(), camera, radius, () => expectedPolygons) : () => {};
      element.dataset.intro = String(!presented && !latest.current.reducedMotion); presented = true;
      const canvas = g.renderer().domElement;
      const scene = g.scene(), previousAfterRender = scene.onAfterRender;
      let announced = false, readyFrame = 0;
      scene.onAfterRender = (...args) => {
        previousAfterRender?.apply(scene, args);
        if ((g.renderer().info?.render?.calls ?? 0) < 3) return;
        // OrbitControls emits change before the camera matrices are committed.
        // Project once after paint, including instantaneous reduced-motion jumps.
        if (projectionPending.current) {
          projectionPending.current = false;
          if (latest.current.selected || latest.current.leaderRef.current?.ownerSVGElement?.style.opacity === "1") leader();
        }
        if (complete && element.dataset.complete !== "true") {
          let polygons = 0;
          scene.traverse(object => { if ((object as Mesh & { __globeObjType?: string }).__globeObjType === "polygon") polygons++; });
          if (polygons === expectedPolygons) element.dataset.complete = "true";
        }
        if (announced) return;
        announced = true;
        element.dataset.ready = "true";
        // Let the first territorial frame paint before secondary queries/widgets.
        readyFrame = requestAnimationFrame(() => {
          readyFrame = requestAnimationFrame(() => {
            readyFrame = 0;
            if (cancelled) return;
            latest.current.onReady?.();
            if (!complete) {
              const finishGeography = () => {
                geometryIdle = undefined;
                if (cancelled) return;
                expectedPolygons = all.length; complete = true;
                g.polygonsData(all);
              };
              geometryIdle = window.requestIdleCallback ? window.requestIdleCallback(finishGeography, { timeout: 150 }) : window.setTimeout(finishGeography, 0);
            }
          });
        });
      };
      canvas.setAttribute("aria-label", latest.current.language === "pt-BR" ? "Globo interativo: arraste para rotacionar; use o seletor para explorar países" : "Interactive globe: drag to rotate; use the selector to explore countries");
      canvas.setAttribute("role", "img"); canvas.tabIndex = 0;
      const key = (event: KeyboardEvent) => {
        const view = g.pointOfView();
        if (event.key.startsWith("Arrow")) {
          focusTarget.current = null;
          event.preventDefault(); control.autoRotate = false;
          g.pointOfView({ lat: Math.max(-80, Math.min(80, view.lat + (event.key === "ArrowUp" ? 10 : event.key === "ArrowDown" ? -10 : 0))), lng: view.lng + (event.key === "ArrowLeft" ? -12 : event.key === "ArrowRight" ? 12 : 0) }, 150);
        }
      };
      canvas.addEventListener("keydown", key);
      const leader = () => {
        const path = latest.current.leaderRef.current;
        const svg = path?.ownerSVGElement, country = countries.get(latest.current.selected ?? ""), workspace = element.closest(".observatory-workspace");
        if (cancelled || !element.isConnected || !workspace || !path || !svg || !country) { if (svg) svg.style.opacity = "0"; return; }
        const origin = latest.current.location ?? country;
        const anchorAltitude = TERRITORY_ALTITUDES.selected + 0.002;
        const point = g.getScreenCoords(origin.lat, origin.lng, anchorAltitude), world = g.getCoords(origin.lat, origin.lng, anchorAltitude), cameraPosition = g.camera().position;
        if (world.x * cameraPosition.x + world.y * cameraPosition.y + world.z * cameraPosition.z <= world.x ** 2 + world.y ** 2 + world.z ** 2) { svg.style.opacity = "0"; return; }
        const area = workspace.getBoundingClientRect(), box = canvas.getBoundingClientRect();
        if (point.x < 0 || point.y < 0 || point.x > box.width || point.y > box.height) { svg.style.opacity = "0"; return; }
        const x = box.left - area.left + point.x, y = box.top - area.top + point.y;
        const label = svg.querySelector("foreignObject");
        const room = box.width - point.x;
        const toRight = room >= 190 || room >= point.x - 1;
        const labelWidth = label?.width.baseVal.value ?? 0;
        const reach = Math.max(0, Math.min(40, (toRight ? room : point.x) - labelWidth - 4));
        const endX = x + (toRight ? reach : -reach);
        const endY = y + (y > 94 ? -60 : 60);
        path.setAttribute("d", `M${x},${y}L${endX},${endY}`);
        svg.querySelectorAll("circle").forEach(dot => { dot.setAttribute("cx", String(x)); dot.setAttribute("cy", String(y)); });
        if (label) {
          label.style.textAlign = toRight ? "left" : "right";
          label.setAttribute("x", String(toRight ? endX : endX - labelWidth));
          label.setAttribute("y", String(endY - 17));
        }
        svg.style.opacity = "1";
      };
      const invalidateProjection = () => {
        if (cancelled) return;
        if (!element.isConnected) { leader(); return; }
        projectionPending.current = true;
      };
      control.addEventListener("change", invalidateProjection);
      const resize = new ResizeObserver(() => {
        if (cancelled || !element.isConnected) return;
        const nextWidth = element.clientWidth, nextHeight = element.clientHeight;
        if (!nextWidth || !nextHeight) return;
        if (nextWidth !== lastWidth || nextHeight !== lastHeight) {
          const view = g.pointOfView(), ratio = (view.altitude + 1) / (altitude(lastWidth, lastHeight, fov) + 1);
          g.width(nextWidth).height(nextHeight);
          const fitted = fitViewport(nextWidth, nextHeight), target = focusTarget.current;
          const remaining = target ? target.until - performance.now() : 0;
          if (target && remaining > 0) {
            g.pointOfView({ lat: target.lat, lng: target.lng, altitude: Math.max(0.65, fitted * target.zoomRatio) }, remaining);
          } else {
            const nextAltitude = Math.max(0.65, Math.min(maximumAltitude.current, ratio * (fitted + 1) - 1));
            if (Math.abs(view.altitude - nextAltitude) > 1e-6) g.pointOfView({ altitude: nextAltitude }, 0);
          }
          lastWidth = nextWidth; lastHeight = nextHeight;
        }
        invalidateProjection();
      });
      resize.observe(element); resize.observe(canvas);
      const workspace = element.closest(".observatory-workspace");
      if (workspace) resize.observe(workspace);
      let visible = true, profileFrame = 0, start = performance.now(), previous = start;
      let frames: number[] = [], level = window.innerWidth < 768 ? 1 : 2, slowWindows = 0, fastWindows = 0, stalledWindows = 0;
      let longTasks = 0;
      let rendered = g.renderer().info?.render?.frame;
      // Geometry stays stable across quality changes; only pixel fill adapts.
      const qualities = [1, 1.25, 1.5];
      const quality = () => { g.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, qualities[level])); element.dataset.quality = ["economy", "balanced", "high"][level]; };
      quality();
      const profile = (now: number) => {
        const duration = now - previous; previous = now;
        if (duration < 1000) frames.push(duration);
        if (now - start >= 2000 && frames.length) {
          const renderFrame = g.renderer().info?.render?.frame;
          const fps = (renderFrame != null && rendered != null ? renderFrame - rendered : frames.length) * 1000 / (now - start), sorted = [...frames].sort((a, b) => a - b);
          rendered = renderFrame;
          element.dataset.geometries = String(g.renderer().info?.memory?.geometries ?? 0);
          element.dataset.textures = String(g.renderer().info?.memory?.textures ?? 0);
          element.dataset.drawCalls = String(g.renderer().info?.render?.calls ?? 0);
          element.dataset.fps = fps.toFixed(1); element.dataset.frameP95 = sorted[Math.floor(sorted.length * 0.95)].toFixed(1);
          element.dataset.longTasks = String(longTasks); element.dataset.slowFrames = String(frames.filter(f => f > 33.4).length);
          // Allow scheduling jitter around the adaptive 30 FPS target.
          stalledWindows = fps < 27 ? stalledWindows + 1 : 0;
          if (fps < 45) { slowWindows++; fastWindows = 0; } else { slowWindows = 0; if (fps > 55) fastWindows++; }
          if (slowWindows >= 2 && level > 0) { level--; quality(); slowWindows = 0; stalledWindows = 0; }
          else if (stalledWindows >= 3 && level === 0) { setCompatibility(true); return; }
          else if (fastWindows >= 4 && level < 2 && window.innerWidth >= 768) { level++; quality(); fastWindows = 0; }
          frames = []; start = now;
        }
        profileFrame = requestAnimationFrame(profile);
      };
      const rendering = () => {
        cancelAnimationFrame(profileFrame);
        if (cancelled || !element.isConnected) return;
        const active = visible && !document.hidden && latest.current.active !== false;
        element.dataset.rendering = String(active);
        if (active) { g.resumeAnimation(); rendered = g.renderer().info?.render?.frame; start = previous = performance.now(); frames = []; profileFrame = requestAnimationFrame(profile); }
        else { g.pauseAnimation(); hideTooltip(); }
      };
      const intersection = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? false; rendering(); }, { threshold: 0.02 }); intersection.observe(element);
      document.addEventListener("visibilitychange", rendering);
      const lost = (event: Event) => { event.preventDefault(); setCompatibility(true); };
      canvas.addEventListener("webglcontextlost", lost);
      const observer = typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask") ? new PerformanceObserver(list => { longTasks += list.getEntries().length; }) : null;
      observer?.observe({ type: "longtask", buffered: true });
      // A small imperative sync avoids rebuilding the WebGL scene on layer, theme, or country changes.
      let synced: GlobeProps | undefined;
      const sync = () => {
        if (cancelled) return;
        const current = latest.current;
        g.polygonsTransitionDuration(current.reducedMotion ? 0 : 350);
        canvas.setAttribute("aria-label", current.language === "pt-BR" ? "Globo interativo: arraste para rotacionar; use o seletor para explorar países" : "Interactive globe: drag to rotate; use the selector to explore countries");
        control.autoRotate = current.active !== false && current.rotating && !current.selected && !current.reducedMotion && !hovered;
        element.dataset.economicReady = String(!!current.snapshot);
        const colorsChanged = !synced || current.snapshot !== synced.snapshot || current.activeBand !== synced.activeBand;

        if (!synced || current.showCentres !== synced.showCentres) g.pointsData(current.showCentres ? [...markers, ...current.geography.centres] : markers);
        if (colorsChanged || !synced || current.selected !== synced.selected) highlight();
        invalidateProjection();
        if (activeTooltip && (colorsChanged || current.language !== synced?.language)) showTooltip(activeTooltip, pointTooltip);
        if (!synced || current.active !== synced.active) rendering();
        synced = current;
      };
      element.addEventListener("observatory-sync", sync);
      sync();
      dispose = () => {
        if (disposed) return;
        disposed = true;
        cancelAnimationFrame(profileFrame); cancelAnimationFrame(readyFrame);
        if (geometryIdle !== undefined) { if (window.cancelIdleCallback) window.cancelIdleCallback(geometryIdle); else window.clearTimeout(geometryIdle); }
        observer?.disconnect(); resize.disconnect(); intersection.disconnect();
        document.removeEventListener("visibilitychange", rendering); control.removeEventListener("change", invalidateProjection); control.removeEventListener("start", cancelFocus);
        canvas.removeEventListener("webglcontextlost", lost); canvas.removeEventListener("keydown", key); element.removeEventListener("observatory-sync", sync);
        element.removeEventListener("pointermove", pointerMove, true); element.removeEventListener("pointerdown", pointerMove, true); element.removeEventListener("pointerleave", pointerLeave);
        window.removeEventListener("scroll", hideTooltip, true); window.removeEventListener("resize", hideTooltip); hideTooltip(); tooltipLayer.remove();
        g.pauseAnimation(); g.scene().traverse(object => { const mesh = object as Mesh; mesh.geometry?.dispose(); const mats = mesh.material ? Array.isArray(mesh.material) ? mesh.material : [mesh.material] : []; for (const mat of mats) { for (const value of Object.values(mat)) if (value instanceof Texture) value.dispose(); mat.dispose(); } });
        scene.onAfterRender = previousAfterRender; restoreTerritorialRendering(); destroyRenderer();
      };
      // Release GPU state on full navigation as well as SPA unmount. A cached
      // document rebuilds its native scene when the browser restores the page.
      window.addEventListener("pagehide", pageHide);
      window.addEventListener("pageshow", pageShow);
    }).catch(() => { if (!cancelled) setCompatibility(true); });
    return () => { cancelled = true; window.removeEventListener("pagehide", pageHide); window.removeEventListener("pageshow", pageShow); dispose(); };
  }, [props.geography, compatibility, retry]);

  useEffect(() => {
    const current = globe.current;
    host.current?.dispatchEvent(new Event("observatory-sync"));
    if (!current) return;
    focusView.current(props.selected);
    projectionPending.current = true;
  }, [props.selected, props.geography, props.reducedMotion, props.location]);
  useEffect(() => { host.current?.dispatchEvent(new Event("observatory-sync")); }, [props.snapshot, props.rotating, props.showCentres, props.language, props.activeBand, props.active]);

  if (compatibility) return (
    <div key="compatibility" className="observatory-compatibility">
      <p role="status">{props.language === "pt-BR" ? "Modo geográfico de compatibilidade" : "Geographical compatibility mode"} <button type="button" onClick={() => { setCompatibility(false); setRetry(n => n + 1); }}>{props.language === "pt-BR" ? "Tentar 3D novamente" : "Retry 3D"}</button></p>
      <svg viewBox="0 0 360 180" aria-label={props.language === "pt-BR" ? "Mapa interativo de países" : "Interactive country map"} role="group">
        {props.geography.features.map(feature => {
          const country = props.geography.countries.find(c => c.iso3 === feature.properties.iso3) as ObservatoryCountry;
          return <path key={feature.properties.iso3} d={mapPath(feature)} fill={feature.properties.iso3 === "ATA" ? "#c4d7df" : countryColor(props.snapshot, feature.properties.iso3)} opacity={props.activeBand !== undefined && countryBand(props.snapshot, feature.properties.iso3) !== props.activeBand && props.selected !== feature.properties.iso3 ? 0.3 : 1} stroke={props.selected === feature.properties.iso3 ? "#ffe49b" : countryStroke(props.snapshot, feature.properties.iso3)} strokeWidth={0.3} role="button" tabIndex={0} aria-label={countryName(country, props.language)} onClick={() => props.onSelect(feature.properties.iso3)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); props.onSelect(feature.properties.iso3); } }}><title>{countryName(country, props.language)} · {observatoryValue(props.snapshot?.values[feature.properties.iso3], props.language)}</title></path>;
        })}
      </svg>
    </div>
  );
  return <div key="webgl" ref={host} className="observatory-globe-stage" data-testid="observatory-globe" />;
});
