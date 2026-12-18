import { FlagImage } from "@/components/currency/FlagImage";
import { PageHeader } from "@/components/portal/PageHeader";
import {
  BackendUnavailableBanner,
  EmptyCard,
  ErrorCard,
  LoadingCard,
} from "@/components/portal/StateCards";
import { useLanguage } from "@/contexts/useLanguage";
import { getPortalCopy } from "@/i18n/portalTranslations";
import { isPlatformBackendConfigured, platformApi } from "@/services/platformApi";
import type { EconomicCalendarEvent } from "@/types/platform";
import { downloadCsv } from "@/utils/csvExport";
import { localizeCategory } from "@/utils/financialFormatters";
import { useQuery } from "@tanstack/react-query";
import { Download, ExternalLink, CalendarDays as PageIcon } from "lucide-react";
import { useMemo, useState } from "react";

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

const PAGE_STEP = 25;

function getFlagCode(country: string): string | null {
  const upper = country.toUpperCase();
  if (upper === "BR" || upper === "US" || upper === "EU") return upper;
  return null;
}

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
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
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

  const dateKeyInTz = (iso: string) => {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone,
      }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  };

  const todayKey = dateKeyInTz(new Date(nowMs).toISOString());

  const formatTimeInTz = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(isPt ? "pt-BR" : "en-US", {
        timeStyle: "short",
        timeZone,
      }).format(new Date(iso));
    } catch {
      return new Date(iso).toLocaleTimeString();
    }
  };

  const formatDateHeading = (isoDateKey: string) => {
    try {
      return new Intl.DateTimeFormat(isPt ? "pt-BR" : "en-US", {
        weekday: "short",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${isoDateKey}T12:00:00Z`));
    } catch {
      return isoDateKey;
    }
  };

  const allItems = query.data?.items ?? [];
  const visibleItems = allItems.slice(0, visibleCount);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ dateKey: string; events: EconomicCalendarEvent[] }> = [];
    for (const ev of visibleItems) {
      const key = dateKeyInTz(ev.scheduledAtUtc);
      const last = groups[groups.length - 1];
      if (last && last.dateKey === key) {
        last.events.push(ev);
      } else {
        groups.push({ dateKey: key, events: [ev] });
      }
    }
    return groups;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleItems, timeZone]);

  const handleExport = () => {
    if (!query.data) return;
    downloadCsv(
      `meridian-economic-calendar-${fromDate}-to-${toDate}.csv`,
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
    <div className="intelligence-page page-calendar">
      <PageHeader title={t.calendar.title} description={t.calendar.subtitle} eyebrow={isPt ? "Agenda econômica" : "Economic agenda"} icon={PageIcon}><div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5 text-xs">
          {(["all", "upcoming", "past"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              onClick={() => { setScope(s); setVisibleCount(PAGE_STEP); }}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${scope === s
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
          onChange={(e) => { setCountry(e.target.value as (typeof COUNTRIES)[number]); setVisibleCount(PAGE_STEP); }}
          className="control-select"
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
          onChange={(e) => { setCategory(e.target.value); setVisibleCount(PAGE_STEP); }}
          className="control-select"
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
          onChange={(e) => { setSource(e.target.value); setVisibleCount(PAGE_STEP); }}
          className="control-select"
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
          className="control-select"
        >
          {TIMEZONES.map((tz) => (
            <option key={tz} value={tz}>{tz}</option>
          ))}
        </select>

        {[30, 60, 120].map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={daysWindow === d}
            onClick={() => { setDaysWindow(d); setVisibleCount(PAGE_STEP); }}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${daysWindow === d
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
          >
            {scope === "past" ? `-${d}D` : `+${d}D`}
          </button>
        ))}

        {allItems.length > 0 && (
          <button
            type="button"
            onClick={handleExport}
            className="action-button"
          >
            <Download className="h-3.5 w-3.5" />
            {t.exportCsv}
          </button>
        )}
      </div></PageHeader>

      {!backendEnabled ? (
        <BackendUnavailableBanner />
      ) : query.isLoading ? (
        <LoadingCard />
      ) : query.error ? (
        <ErrorCard message={(query.error as Error).message} onRetry={() => void query.refetch()} />
      ) : allItems.length === 0 ? (
        <EmptyCard message={t.calendar.noEvents} />
      ) : (
        <div className="calendar-agenda">
          {groupedByDate.map((group) => {
            const isToday = group.dateKey === todayKey;
            const isPastDate = group.dateKey < todayKey;
            return (
              <section
                key={group.dateKey}
                className="financial-surface calendar-day"
              >
                <header>
                  <time dateTime={group.dateKey}>
                    <strong>{group.dateKey.slice(-2)}</strong>
                    {formatDateHeading(group.dateKey)}
                  </time>
                  <div>
                    {isToday && (
                      <span className="rounded-md bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                        {isPt ? "Hoje" : "Today"}
                      </span>
                    )}
                    {!isToday && (
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${isPastDate
                            ? "border-border bg-background text-muted-foreground"
                            : "border-primary/40 bg-primary/10 text-primary"
                          }`}
                      >
                        {isPastDate ? (isPt ? "Realizado" : "Released") : (isPt ? "Programado" : "Scheduled")}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {group.events.length} {group.events.length === 1 ? (isPt ? "evento" : "event") : (isPt ? "eventos" : "events")}
                  </span>
                </header>
                <div className="overflow-x-auto">
                  <table className="financial-table calendar-table">
                    <thead className="border-b border-border/60 text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">{isPt ? `Hora (${timeZone})` : `Time (${timeZone})`}</th>
                        <th className="px-4 py-2.5">{isPt ? "País" : "Country"}</th>
                        <th className="px-4 py-2.5">{isPt ? "Categoria" : "Category"}</th>
                        <th className="px-4 py-2.5">{isPt ? "Divulgação" : "Release"}</th>
                        <th className="px-4 py-2.5">{isPt ? "Publicado / Anterior" : "Actual / Prev"}</th>
                        <th className="px-4 py-2.5">{isPt ? "Fonte" : "Source"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {group.events.map((ev) => {
                        const flagCode = getFlagCode(ev.country);
                        const isFutureEvent = Date.parse(ev.scheduledAtUtc) > nowMs;
                        return (
                          <tr
                            key={ev.id}
                            className={`hover:bg-accent/30 ${isFutureEvent ? "" : "opacity-85"}`}
                          >
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                              <div>{formatTimeInTz(ev.scheduledAtUtc)}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {isPt ? "Origem:" : "Origin:"} {ev.timeZoneId}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-semibold">
                              <span className="inline-flex items-center gap-1.5">
                                {flagCode && <FlagImage countryCode={flagCode} original decorative />}
                                <span>{ev.country}</span>
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                                {localizeCategory(ev.category, language)}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-medium text-foreground" title={ev.title}>
                              {ev.title}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums text-muted-foreground">
                              <span className="calendar-values-label" aria-hidden="true">{isPt ? "Publicado / Anterior" : "Actual / Prev"}</span>
                              {isFutureEvent ? "—" : (ev.actual ?? "—")} / {ev.previous ?? "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          {visibleCount < allItems.length && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                className="action-button"
              >
                {isPt
                  ? `Carregar mais eventos (${visibleCount}/${allItems.length})`
                  : `Load more events (${visibleCount}/${allItems.length})`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
