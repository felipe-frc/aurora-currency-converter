import { useLanguage } from "@/contexts/useLanguage";
import { Link } from "wouter";

export default function NotFound() {
  const { t } = useLanguage();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
      <div className="text-center">
        <h1 className="mb-3 text-4xl font-bold">404</h1>
        <p className="mb-6 text-muted-foreground">
          {t("notFoundMessage")}
        </p>
        <Link
          href="/"
          className="font-medium text-primary hover:underline"
        >
          {t("backToHome")}
        </Link>
      </div>
    </div>
  );
}
