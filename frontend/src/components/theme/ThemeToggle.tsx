import { useLanguage } from "@/contexts/useLanguage";
import { useTheme } from "@/contexts/useTheme";
import { Settings } from "lucide-react";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();

  const isDark = theme === "dark";
  const label = isDark ? t("themeToLight") : t("themeToDark");

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="portal-utility portal-theme"
      aria-label={label}
      title={label}
    >
      <Settings size={22} aria-hidden="true" />
    </button>
  );
}
