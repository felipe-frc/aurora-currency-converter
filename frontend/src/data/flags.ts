import { getCurrency } from "./currencies";

// One local catalogue serves the globe, tooltip, selectors and economic panels.
// Original SVG viewBoxes preserve rectangular, square and non-rectangular flags.
const assets = import.meta.glob<string>("../assets/flags/*.svg", { eager: true, query: "?url&no-inline", import: "default" });
export const localCountryFlags: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(assets).filter(([path]) => !path.endsWith("/eu.svg")).map(([path, url]) => [path.split("/").pop()!.replace(".svg", "").toUpperCase(), url])
);
export function countryFlagUrl(iso2: string): string | undefined {
  const code = iso2.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? localCountryFlags[code] : undefined;
}

export function currencyFlagRegion(code: string): string | undefined {
  if (["XAF", "XOF", "XCD", "XPF", "XDR"].includes(code)) return;
  const points = getCurrency(code)?.emojiCode.split("-");
  if (points?.length !== 2) return;
  const region = points.map(point => String.fromCharCode(parseInt(point, 16) - 0x1f1e6 + 65)).join("");
  return /^[A-Z]{2}$/.test(region) ? region : undefined;
}

export function currencyFlagUrl(code: string): string | undefined {
  if (code === "EUR") return assets["../assets/flags/eu.svg"];
  const region = currencyFlagRegion(code);
  return region ? countryFlagUrl(region) : undefined;
}
