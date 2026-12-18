import { describe, expect, it } from "vitest";
import type { CountryFeature } from "@/types/platform";
import { locateTerritory } from "./observatoryGeography";

const square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
const feature = (coordinates: number[][][], iso3 = "AAA"): CountryFeature => ({ type: "Feature", properties: { iso3 }, geometry: { type: "Polygon", coordinates } });
describe("local territorial identification without proximity guesses", () => {
  it("handles interiors, holes, shared borders, overlapping territories and invalid coordinates conservatively", () => {
    const map = [feature([square, [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]])];
    expect(locateTerritory(map, { lat: 8, lng: 8 }).iso3).toBe("AAA");
    expect(locateTerritory(map, { lat: 3, lng: 3 }).iso3).toBeUndefined();
    expect(locateTerritory(map, { lat: 2, lng: 3 }).ambiguous).toBe(true);
    expect(locateTerritory(map, { lat: 0, lng: 5 }).ambiguous).toBe(true);
    expect(locateTerritory([...map, feature([square], "BBB")], { lat: 8, lng: 8 }).ambiguous).toBe(true);
    for (const point of [{ lat: 100, lng: 0 }, { lat: 0, lng: 181 }, { lat: NaN, lng: 0 }, { lat: 25, lng: 25 }]) expect(locateTerritory(map, point).iso3).toBeUndefined();
    expect(locateTerritory([feature([[[0, 0]]])], { lat: 0, lng: 0 }).iso3).toBeUndefined();
  });
  it("handles dateline islands and MultiPolygon territories without matching the opposite hemisphere", () => {
    const island = [[179, -10], [-179, -10], [-179, -8], [179, -8], [179, -10]];
    const map: CountryFeature[] = [{ ...feature([]), geometry: { type: "MultiPolygon", coordinates: [[square], [island]] } }];
    expect(locateTerritory(map, { lat: -9, lng: 179.5 }).iso3).toBe("AAA");
    expect(locateTerritory(map, { lat: -9, lng: -179.5 }).iso3).toBe("AAA");
    expect(locateTerritory(map, { lat: -9, lng: 0 }).iso3).toBeUndefined();
    expect(locateTerritory(map, { lat: 5, lng: 5 }).iso3).toBe("AAA");
    const pole = [[-180, -90], [-180, -70], [-90, -70], [0, -70], [90, -70], [180, -70], [180, -90], [-180, -90]];
    expect(locateTerritory([feature([pole], "ATA")], { lat: -85, lng: 40 }).iso3).toBe("ATA");
  });
});
