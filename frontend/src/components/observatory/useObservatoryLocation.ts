import { useEffect, useRef, useState } from "react";
import type { CountryFeature } from "@/types/platform";
import { locateTerritory, type GeographicPoint } from "./observatoryGeography";

type LocationStatus = "idle" | "locating" | "located" | "denied" | "timeout" | "unavailable" | "unsupported" | "insecure" | "unmatched";
const messages: Record<Exclude<LocationStatus, "idle">, [string, string]> = {
  locating: ["Obtendo localização…", "Getting your location…"],
  located: ["Localização identificada neste dispositivo.", "Location identified on this device."],
  denied: ["Permissão de localização negada. Use a seleção manual.", "Location permission denied. Use manual selection."],
  timeout: ["A localização demorou demais. Tente novamente ou selecione um país.", "Location timed out. Retry or select a country."],
  unavailable: ["Localização indisponível. Use a seleção manual.", "Location unavailable. Use manual selection."],
  unsupported: ["Este navegador não oferece geolocalização. Selecione um país.", "This browser does not support geolocation. Select a country."],
  insecure: ["A localização requer uma conexão segura. Selecione um país.", "Location requires a secure connection. Select a country."],
  unmatched: ["Não foi possível identificar o território com segurança neste mapa. Selecione manualmente.", "This map cannot reliably identify your territory. Select it manually."],
};
export function useObservatoryLocation(features: CountryFeature[] | undefined, onLocated: (iso3: string, point: GeographicPoint) => void, language: string) {
  const [status, setStatus] = useState<LocationStatus>("idle");
  const generation = useRef(0), latest = useRef({ features, onLocated });
  useEffect(() => { latest.current = { features, onLocated }; }, [features, onLocated]);
  useEffect(() => () => { generation.current++; }, []);
  const cancel = () => { generation.current++; setStatus("idle"); };
  const locate = () => {
    const request = ++generation.current;
    if (!window.isSecureContext) { setStatus("insecure"); return; }
    if (!navigator.geolocation) { setStatus("unsupported"); return; }
    setStatus("locating");
    // Only this voluntary click requests coordinates; no watch, storage, logs or network.
    try {
      navigator.geolocation.getCurrentPosition(position => {
        if (generation.current !== request) return;
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        const result = locateTerritory(latest.current.features ?? [], point);
        // Reject a reported accuracy area crossing a border or the available coastline.
        const accuracy = position.coords.accuracy;
        const reliable = result.iso3 && Number.isFinite(accuracy) && accuracy >= 0 && [0, 45, 90, 135, 180, 225, 270, 315].every(angle => {
          const radians = angle * Math.PI / 180;
          const lat = point.lat + Math.sin(radians) * accuracy / 111_320;
          const lng = ((point.lng + Math.cos(radians) * accuracy / (111_320 * Math.max(0.001, Math.cos(point.lat * Math.PI / 180))) + 540) % 360) - 180;
          return locateTerritory(latest.current.features ?? [], { lat, lng }).iso3 === result.iso3;
        });
        if (!reliable || !result.iso3) { setStatus("unmatched"); return; }
        setStatus("located"); latest.current.onLocated(result.iso3, point);
      }, error => {
        if (generation.current !== request) return;
        setStatus(error.code === 1 ? "denied" : error.code === 3 ? "timeout" : "unavailable");
      }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 0 });
    } catch { if (generation.current === request) setStatus("unavailable"); }
  };
  return { locate, cancel, status, message: status === "idle" ? "" : messages[status][language === "pt-BR" ? 0 : 1] };
}
