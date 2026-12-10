import { LineSegments, Mesh, PerspectiveCamera, ShaderMaterial, Vector3, type Object3D, type Scene } from "three";

import type { CountryFeature } from "@/types/platform";

/** Split only native data records; coordinate arrays and final polygon count stay unchanged. */
export function initialTerritories(features: CountryFeature[], latitude: number, longitude: number, horizon: number) {
  const all: CountryFeature[] = features.flatMap(feature => feature.geometry.type === "Polygon" ? [feature] :
    (feature.geometry.coordinates as number[][][][]).map(coordinates => ({ ...feature, geometry: { type: "Polygon" as const, coordinates } })));
  const lat = latitude * Math.PI / 180, lng = longitude * Math.PI / 180;
  const facing = all.filter(feature => (feature.geometry.coordinates as number[][][])[0].some(([x, y]) => {
    const phi = y * Math.PI / 180, lambda = x * Math.PI / 180;
    return Math.sin(phi) * Math.sin(lat) + Math.cos(phi) * Math.cos(lat) * Math.cos(lambda - lng) >= horizon;
  }));
  return { all, facing };
}

export const TERRITORY_ALTITUDES = { base: 0.004, hover: 0.018, selected: 0.028 };

// Native contours are only 0.01 world units above the caps (radius 100).
// The default 0.05–125000 camera loses that separation in a 24-bit depth buffer.
export function fitClippingPlanes(camera: PerspectiveCamera, radius: number, maximumAltitude: number) {
  camera.near = radius * 0.05;
  camera.far = radius * (maximumAltitude + 3);
  camera.updateProjectionMatrix();
}

/** Refine and conservatively cull existing Globe.GL objects; no extra geometry. */
export function prepareTerritorialRendering(scene: Scene, camera: PerspectiveCamera, radius: number, expectedPolygons?: () => number) {
  type Territory = { group: Object3D; cap: Mesh; normal: Vector3; angularRadius: number };
  let territories: Territory[] = [];
  let atmosphereReady = false;
  const direction = new Vector3();
  const previous = scene.onBeforeRender;
  scene.onBeforeRender = (...args) => {
    previous?.apply(scene, args);
    const collectTerritories = !territories.length || !!expectedPolygons && territories.length !== expectedPolygons();
    if (collectTerritories) territories = [];
    if (collectTerritories || !atmosphereReady) {
      scene.traverse(group => {
        const kind = (group as Object3D & { __globeObjType?: string }).__globeObjType;
        if (kind === "atmosphere" && group instanceof Mesh && group.material instanceof ShaderMaterial) {
          const { coefficient, power } = group.material.uniforms;
          if (coefficient && power) { coefficient.value = 0.2; power.value = 2.6; atmosphereReady = true; }
        }
        if (!collectTerritories || kind !== "polygon") return;
        const [cap, stroke] = group.children;
        if (!(cap instanceof Mesh) || !(stroke instanceof LineSegments)) return;
        const materials = Array.isArray(cap.material) ? cap.material : [cap.material];
        for (const material of materials) {
          // Bias the filled surface, not the contour. Depth testing remains on.
          material.polygonOffset = true;
          material.polygonOffsetFactor = 1;
          material.polygonOffsetUnits = 1;
        }
        stroke.material.depthWrite = false;
        stroke.geometry.computeBoundingSphere();
        const bounds = stroke.geometry.boundingSphere!;
        const distance = bounds.center.length();
        territories.push({ group, cap, normal: stroke.localToWorld(bounds.center.clone()).normalize(), angularRadius: distance > bounds.radius ? Math.asin(bounds.radius / distance) : Math.PI });
      });
    }
    const distance = camera.position.length();
    direction.copy(camera.position).normalize();
    const horizon = Math.acos(Math.min(1, radius / distance));
    for (const territory of territories) {
      // Native altitude transitions scale the existing cap and line together.
      const scale = territory.cap.scale.x;
      const elevatedHorizon = Math.acos(Math.min(1, 1 / Math.max(1, scale)));
      const extent = horizon + elevatedHorizon + territory.angularRadius;
      territory.group.visible = extent >= Math.PI || territory.normal.dot(direction) >= Math.cos(extent);
      // Side walls matter for raised territories, not almost-flat base caps.
      // Toggle the existing material; keep the mesh/geometry and transitions.
      const materials = territory.cap.material;
      if (Array.isArray(materials) && materials.length > 1) materials[0].visible = scale > 1 + TERRITORY_ALTITUDES.base + 0.001;
    }
  };
  return () => { scene.onBeforeRender = previous; territories = []; };
}
