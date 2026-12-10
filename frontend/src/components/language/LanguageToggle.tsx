import { useLanguage } from "@/contexts/useLanguage";
import { ChevronDown } from "lucide-react";

export function LanguageToggle() {
  const { language, toggleLanguage, t } = useLanguage();

  const languageLabel = language === "pt-BR" ? "PT" : "EN";

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      className="portal-utility portal-language"
      aria-label={t("toggleLanguage")}
      title={t("toggleLanguage")}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m12 2 9 4v7c0 4-5 7-9 9-4-2-9-5-9-9V6z" />
        <circle cx="12" cy="11" r="5" />
        <path d="M7 11h10M12 6c-3 3-3 7 0 10 3-3 3-7 0-10Z" />
      </svg>
      <span>{languageLabel}</span>
      <ChevronDown size={12} aria-hidden="true" />
    </button>
  );
}
