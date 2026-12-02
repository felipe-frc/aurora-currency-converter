import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, ExternalLink } from "lucide-react";
import {
  BackendUnavailableBanner,
  EmptyCard,
  ErrorCard,
  LoadingCard,
} from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import { downloadCsv } from "@/utils/csvExport";
import { localizeCategory } from "@/utils/financialFormatters";

const TIMEZONES = [
  "America/Sao_Paulo",
  "UTC",
  "America/New_York",
  "Europe/Berlin",
  "Europe/London",
];

const COUNTRIES = ["ALL", "BR", "US", "EU"] as const;

const CATEGORIES = [
  "ALL",
  "Monetary Policy",
  "Inflation",
  "GDP",
  "Labor",
  "Industry",
  "Retail & Services",
  "Trade",
];

const SOURCES = [
  { value: "", labelPt: "Todas as fontes", labelEn: "All sources" },
  { value: "IBGE", labelPt: "IBGE", labelEn: "IBGE" },
  { value: "Copom", labelPt: "BCB Copom", labelEn: "BCB Copom" },
  { value: "Federal Reserve", labelPt: "Federal Reserve (FOMC)", labelEn: "Federal Reserve (FOMC)" },
  { value: "BLS", labelPt: "U.S. BLS", labelEn: "U.S. BLS" },
  { value: "BEA", labelPt: "U.S. BEA", labelEn: "U.S. BEA" },
  { value: "ECB", labelPt: "BCE (ECB)", labelEn: "ECB" },
  { value: "Eurostat", labelPt: "Eurostat", labelEn: "Eurostat" },
];

export default function CalendarPage() {
  const { language } = useLanguage();
  const isPt = language === "pt-BR";
  const t = getPortalCopy(language);
  const backendEnabled = isPlatformBackendConfigured();

  const [daysWindow, setDaysWindow] = useState(60);
  const [country, setCountry] = useState<(typeof COUNTRIES)[number]>("ALL");
  const [category, setCategory] = useState("ALL");
  const [source, setSource] = useState("");
  const [scope, setScope] = useState<"all" | "upcoming" | "past">("all");
  const [timeZone, setTimeZone] = useState("America/Sao_Paulo");
  const [nowMs] = useState(() => Date.now());

  const fromDate =
    scope === "past"
      ? new Date(nowMs - daysWindow * 86400_000).toISOString().slice(0, 10)
      : new Date(nowMs - 30 * 86400_000).toISOString().slice(0, 10);
  const toDate =
    scope === "past"
      ? new Date(nowMs).toISOString().slice(0, 10)
      : new Date(nowMs + daysWindow * 86400_000).toISOString().slice(0, 10);

  const query = useQuery({
    queryKey: ["calendar", fromDate, toDate, country, category, source, scope],
    queryFn: ({ signal }) =>
      platformApi.getCalendarEvents(
        fromDate,
        toDate,
        country === "ALL" ? undefined : country,
        category === "ALL" ? undefined : category,
        1,
        100,
        signal,
        source || undefined,
        scope
      ),
    enabled: backendEnabled,
  });

  const formatInTz = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(isPt ? "pt-BR" : "en-US", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone,
      }).format(new Date(iso));
    } catch {
      return new Date(iso).toLocaleString();
    }
  };

  const handleExport = () => {
    if (!query.data) return;
    downloadCsv(
      `aurora-economic-calendar-${fromDate}-to-${toDate}.csv`,
      ["ScheduledUTC", "OriginTimeZone", "Country", "Category", "Title", "Actual", "Previous", "Source"],
      query.data.items.map((e) => [
        e.scheduledAtUtc,
        e.timeZoneId,
        e.country,
        e.category,
        e.title,
        e.actual ?? "",
        e.previous ?? "",
        e.sourceName,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t.calendar.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.calendar.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5 text-xs">
            {(["all", "upcoming", "past"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  scope === s
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s === "all"
                  ? isPt ? "Todos" : "All"
                  : s === "upcoming"
                    ? isPt ? "Futuros" : "Upcoming"
                    : isPt ? "Passados" : "Past"}
              </button>
            ))}
          </div>

          <select
            aria-label={isPt ? "País ou região" : "Country or region"}
            value={country}
            onChange={(e) => setCountry(e.target.value as (typeof COUNTRIES)[number])}
            className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
          >
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c === "ALL" ? (isPt ? "Todos os países" : "All countries") : c}
              </option>
            ))}
          </select>

          <select
            aria-label={t.calendar.categoryLabel}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "ALL" ? t.calendar.allCategories : localizeCategory(c, language)}
              </option>
            ))}
          </select>

          <select
            aria-label={isPt ? "Fonte" : "Source"}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
          >
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {isPt ? s.labelPt : s.labelEn}
              </option>
            ))}
          </select>

          <select
            aria-label={t.calendar.timezoneLabel}
            value={timeZone}
            onChange={(e) => setTimeZone(e.target.value)}
            className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
          >
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>

          {[30, 60, 120].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDaysWindow(d)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                daysWindow === d
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {scope === "past" ? `-${d}D` : `+${d}D`}
            </button>
          ))}

          {query.data && query.data.items.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
            >
              <Download className="h-3.5 w-3.5" />
              {t.exportCsv}
            </button>
          )}
        </div>
      </div>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : query.isLoading ? (
        <LoadingCard />
      ) : query.error ? (
        <ErrorCard message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyCard message={t.calendar.noEvents} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card/70 backdrop-blur-md">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/60 bg-background/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3">
                  {isPt ? `Data / Hora (${timeZone})` : `Date / Time (${timeZone})`}
                </th>
                <th className="px-4 py-3">{isPt ? "País" : "Country"}</th>
                <th className="px-4 py-3">{isPt ? "Categoria" : "Category"}</th>
                <th className="px-4 py-3">{isPt ? "Divulgação" : "Release"}</th>
                <th className="px-4 py-3">{isPt ? "Publicado / Anterior" : "Actual / Prev"}</th>
                <th className="px-4 py-3">{isPt ? "Fonte" : "Source"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {query.data.items.map((ev) => (
                <tr key={ev.id} className="hover:bg-accent/30">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                    <div>{formatInTz(ev.scheduledAtUtc)}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {isPt ? "Origem:" : "Origin:"} {ev.timeZoneId}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold">{ev.country}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
                      {localizeCategory(ev.category, language)}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground">{ev.title}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {ev.actual ?? "—"} / {ev.previous ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    {ev.sourceUrl ? (
                      <a
                        href={ev.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        {ev.sourceName}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      ev.sourceName
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
