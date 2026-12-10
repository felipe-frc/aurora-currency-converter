import type { CountryFeature } from "@/types/platform";

export interface GeographicPoint { lat: number; lng: number }
type Containment = "outside" | "inside" | "boundary";
// Unwrap small rings crossing the dateline; keep pole-spanning GeoJSON rings intact.
function ringContains(ring: number[][], point: GeographicPoint): Containment {
  if (ring.length < 4) return "outside";
  const normalized = ring.map(([lng]) => (lng + 360) % 360).sort((a, b) => a - b);
  let gap = 0, cut = 0;
  normalized.forEach((lng, i) => {
    const next = normalized[(i + 1) % normalized.length] + (i === normalized.length - 1 ? 360 : 0);
    if (next - lng > gap) { gap = next - lng; cut = next % 360; }
  });
  const longitude = (lng: number) => {
    if (gap <= 180) return lng;
    const value = (lng + 360) % 360;
    return value < cut ? value + 360 : value;
  };
  const x = longitude(point.lng), y = point.lat;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = longitude(ring[j][0]), ay = ring[j][1], bx = longitude(ring[i][0]), by = ring[i][1];
    const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
    if (Math.abs(cross) < 1e-8 && x >= Math.min(ax, bx) - 1e-8 && x <= Math.max(ax, bx) + 1e-8 && y >= Math.min(ay, by) - 1e-8 && y <= Math.max(ay, by) + 1e-8) return "boundary";
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside ? "inside" : "outside";
}
function polygonContains(polygon: number[][][], point: GeographicPoint): Containment {
  const outer = ringContains(polygon[0] ?? [], point);
  if (outer !== "inside") return outer;
  for (const hole of polygon.slice(1)) {
    const result = ringContains(hole, point);
    if (result === "boundary") return result;
    if (result === "inside") return "outside";
  }
  return "inside";
}
export function locateTerritory(features: CountryFeature[], point: GeographicPoint): { iso3?: string; ambiguous: boolean } {
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) return { ambiguous: false };
  const matches = new Set<string>();
  let boundary = false;
  for (const feature of features) {
    const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates as number[][][]] : feature.geometry.coordinates as number[][][][];
    for (const polygon of polygons) {
      const result = polygonContains(polygon, point);
      if (result === "boundary") boundary = true;
      if (result === "inside") matches.add(feature.properties.iso3);
    }
  }
  return boundary || matches.size > 1 ? { ambiguous: true } : { iso3: matches.values().next().value, ambiguous: false };
}
