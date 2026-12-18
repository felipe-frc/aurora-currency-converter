import { useEffect, useState } from "react";
import { countryFlagUrl, currencyFlagRegion, currencyFlagUrl } from "@/data/flags";
import { Globe2 } from "lucide-react";
import { useLanguage } from "@/contexts/useLanguage";
import { getCurrency } from "@/data/currencies";

const TWEMOJI_CDN =
  "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg";


type FlagPreview = { src: string; aspectRatio?: number };
const flagPreviews = new Map<string, Promise<FlagPreview>>();
function flagPreview(src: string): Promise<FlagPreview> {
  const cached = flagPreviews.get(src);
  if (cached) return cached;
  const preview = new Promise<FlagPreview>(resolve => {
    const image = new Image(); image.decoding = "async";
    image.onerror = () => resolve({ src });
    image.onload = () => {
      try {
        const aspectRatio = image.naturalWidth / image.naturalHeight;
        const canvas = document.createElement("canvas");
        canvas.height = 64; canvas.width = Math.max(1, Math.round(64 * aspectRatio));
        const context = canvas.getContext("2d");
        if (!context) { resolve({ src }); return; }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          if (!blob) { resolve({ src }); return; }
          const reader = new FileReader();
          reader.onload = () => resolve({ src: String(reader.result), aspectRatio });
          reader.onerror = () => resolve({ src });
          reader.readAsDataURL(blob);
        }, "image/png");
      } catch { resolve({ src }); }
    };
    image.src = src;
  });
  // Only small decoded previews are retained; SVGs remain the sole catalogue.
  if (flagPreviews.size >= 64) flagPreviews.delete(flagPreviews.keys().next().value!);
  flagPreviews.set(src, preview);
  return preview;
}
function FlagPreviewImage({ src, alt }: { src: string; alt: string }) {
  const [preview, setPreview] = useState<FlagPreview & { original: string }>();
  useEffect(() => {
    let cancelled = false;
    void flagPreview(src).then(result => { if (!cancelled) setPreview({ ...result, original: src }); });
    return () => { cancelled = true; };
  }, [src]);
  const current = preview?.original === src ? preview : undefined;
  return <img src={current?.src} style={current?.aspectRatio ? { aspectRatio: current.aspectRatio } : undefined} alt={alt} decoding="async" />;
}

type FlagImageProps = {
  code?: string;
  countryCode?: string;
  sizeClass?: string;
  circular?: boolean;
  decorative?: boolean;
  original?: boolean;
  rasterize?: boolean;
};

export function FlagImage({ code, countryCode, sizeClass, circular = false, decorative = false, original = false, rasterize = false }: FlagImageProps) {
  const { language, t } = useLanguage();
  const dimensions = sizeClass ?? (original ? "" : "w-8 h-8");
  const currency = code ? getCurrency(code) : undefined;
  if (countryCode !== undefined || original) {
    const region = countryCode ?? (code ? currencyFlagRegion(code) : undefined);
    const src = countryCode !== undefined ? countryCode === "EU" ? currencyFlagUrl("EUR") : countryFlagUrl(countryCode) : code ? currencyFlagUrl(code) : undefined;
    const label = language === "pt-BR" ? "Bandeira indisponível neste catálogo" : "Flag unavailable in this catalogue";
    if (!src) return <span className={`observatory-flag observatory-flag-fallback ${dimensions}`} role={decorative ? undefined : "img"} aria-label={decorative ? undefined : label} aria-hidden={decorative || undefined} title={label}>{countryCode !== undefined ? countryCode || "—" : <Globe2 size={20} aria-hidden="true" />}</span>;
    return <span className={`${original ? "observatory-flag" : "country-flag"} ${dimensions}`}>{rasterize ? <FlagPreviewImage src={src} alt={decorative ? "" : region ?? ""} /> : <img src={src} alt={decorative ? "" : region ?? ""} loading="lazy" decoding="async" />}</span>;
  }

  if (!currency) {
    return null;
  }

  return (
    <img
      src={`${TWEMOJI_CDN}/${currency.emojiCode}.svg`}
      alt={decorative ? "" : `${t("flagLabel")} ${currency.names[language]}`}
      className={`${dimensions} ${circular ? "rounded-full" : "rounded-md drop-shadow-lg"} object-cover`}
      width={32}
      height={32}
      loading="lazy"
    />
  );
}
