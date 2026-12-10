// One local catalogue serves the globe, tooltip, selectors and economic panels.
// Original SVG viewBoxes preserve rectangular, square and non-rectangular flags.
const assets = import.meta.glob<string>("../assets/flags/*.svg", { eager: true, query: "?url&no-inline", import: "default" });
export const localCountryFlags: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(assets).map(([path, url]) => [path.split("/").pop()!.replace(".svg", "").toUpperCase(), url])
);
export function countryFlagUrl(iso2: string): string | undefined {
  const code = iso2.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? localCountryFlags[code] : undefined;
}
