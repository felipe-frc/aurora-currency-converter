using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Aurora.Application.Abstractions;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

/// <summary>
/// Aggregates official international macroeconomic release calendars from authorized public sources:
/// - Banco Central do Brasil (Copom API)
/// - U.S. Bureau of Economic Analysis (BEA Official iCalendar)
/// - U.S. Bureau of Labor Statistics (BLS Official iCalendar)
/// - Federal Reserve (FOMC Official Schedule)
/// - European Central Bank (ECB Governing Council & Press Calendar)
/// - Eurostat (Official Release Calendar)
/// All timestamps are converted accurately from their source IANA timezone (DST-aware) to UTC.
/// Never invents market forecasts; populates Actual only from official source text (e.g. Copom Selic decision).
/// </summary>
public sealed partial class InternationalCalendarProvider : IEconomicCalendarProvider
{
    private const string ProviderDisplayName = "Calendário Internacional Oficial (BCB, Fed, BLS, BEA, BCE, Eurostat)";
    private static readonly TimeZoneInfo TzSaoPaulo = ResolveTz("America/Sao_Paulo", "E. South America Standard Time", -3);
    private static readonly TimeZoneInfo TzNewYork = ResolveTz("America/New_York", "Eastern Standard Time", -5);
    private static readonly TimeZoneInfo TzBerlin = ResolveTz("Europe/Berlin", "W. Europe Standard Time", 1);
    private static readonly TimeZoneInfo TzBrussels = ResolveTz("Europe/Brussels", "Romance Standard Time", 1);

    private readonly IHttpClientFactory? _httpClientFactory;
    private readonly HttpClient? _directHttpClient;
    private readonly IFinancialTelemetry _telemetry;

    public InternationalCalendarProvider(
        IHttpClientFactory httpClientFactory,
        IFinancialTelemetry telemetry)
    {
        _httpClientFactory = httpClientFactory;
        _telemetry = telemetry;
    }

    internal InternationalCalendarProvider(
        HttpClient httpClient,
        IFinancialTelemetry telemetry)
    {
        _directHttpClient = httpClient;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "international-calendar";
    public bool IsEnabled => true;

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        ProviderDisplayName,
        "calendar",
        ProviderOperationalState.Active,
        RequiresApiKey: false,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "Fontes públicas oficiais (BCB ODbL, BEA/BLS/Fed Domínio Público, BCE/Eurostat Open Data)",
        AttributionText: "Sources: BCB Copom, Federal Reserve FOMC, U.S. BLS, U.S. BEA, European Central Bank, Eurostat",
        DocumentationUrl: "https://www.bea.gov/news/schedule/full",
        RateLimitSummary: "Feeds oficiais iCalendar/JSON/HTML com cache de 2h em PostgreSQL/Redis",
        UnavailabilityReason: null);

    public async Task<IReadOnlyList<EconomicCalendarEvent>> FetchEventsAsync(
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var sw = Stopwatch.StartNew();
        var client = _directHttpClient ?? _httpClientFactory!.CreateClient("international-calendar");
        var all = new List<EconomicCalendarEvent>();

        var tasks = new[]
        {
            SafeFetchAsync(() => FetchBcbCopomAsync(client, fromDate, toDate, cancellationToken)),
            SafeFetchAsync(() => FetchBeaIcsAsync(client, fromDate, toDate, cancellationToken)),
            SafeFetchAsync(() => FetchBlsIcsAsync(client, fromDate, toDate, cancellationToken)),
            SafeFetchAsync(() => FetchFedFomcAsync(client, fromDate, toDate, cancellationToken)),
            SafeFetchAsync(() => FetchEcbCalendarAsync(client, fromDate, toDate, cancellationToken)),
            SafeFetchAsync(() => FetchEurostatCalendarAsync(client, fromDate, toDate, cancellationToken)),
        };

        var batches = await Task.WhenAll(tasks);
        foreach (var batch in batches)
        {
            all.AddRange(batch);
        }

        sw.Stop();
        _telemetry.RecordProviderCall(ProviderSlug, all.Count > 0 ? "ok" : "empty", sw.Elapsed.TotalMilliseconds);

        return all
            .GroupBy(e => e.ExternalEventId, StringComparer.OrdinalIgnoreCase)
            .Select(g => g.First())
            .OrderBy(e => e.ScheduledAtUtc)
            .ToArray();
    }

    private static async Task<IReadOnlyList<EconomicCalendarEvent>> SafeFetchAsync(
        Func<Task<IReadOnlyList<EconomicCalendarEvent>>> loader)
    {
        try
        {
            return await loader();
        }
        catch
        {
            return [];
        }
    }

    private static async Task<IReadOnlyList<EconomicCalendarEvent>> FetchBcbCopomAsync(
        HttpClient client,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken ct)
    {
        using var resp = await client.GetAsync("https://www.bcb.gov.br/api/servico/sitebcb/copom/comunicados?quantidade=16", ct);
        if (!resp.IsSuccessStatusCode)
        {
            return [];
        }

        await using var stream = await resp.Content.ReadAsStreamAsync(ct);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
        if (!doc.RootElement.TryGetProperty("conteudo", out var arr) || arr.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        var ingestedAt = DateTimeOffset.UtcNow;
        var results = new List<EconomicCalendarEvent>();

        foreach (var item in arr.EnumerateArray())
        {
            var dateStr = item.TryGetProperty("dataReferencia", out var dEl) ? dEl.GetString() : null;
            var title = item.TryGetProperty("titulo", out var tEl) ? tEl.GetString()?.Trim() : null;
            var meetingNum = item.TryGetProperty("nro_reuniao", out var nEl) && nEl.TryGetInt32(out var n) ? n : 0;

            if (string.IsNullOrWhiteSpace(dateStr) ||
                string.IsNullOrWhiteSpace(title) ||
                !DateOnly.TryParseExact(dateStr, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            {
                continue;
            }

            if (date < fromDate || date > toDate)
            {
                continue;
            }

            // Official Copom Selic decision release time: 18:30 America/Sao_Paulo
            var localDt = date.ToDateTime(new TimeOnly(18, 30));
            var utc = LocalToUtc(localDt, TzSaoPaulo);

            string? actualSelic = null;
            var rateMatch = CopomRateRegex().Match(title);
            if (rateMatch.Success)
            {
                actualSelic = $"{rateMatch.Groups[1].Value}% a.a.";
            }

            results.Add(new EconomicCalendarEvent(
                meetingNum > 0 ? $"bcb-copom:{meetingNum}" : $"bcb-copom:{date:yyyyMMdd}",
                title,
                "BR",
                "Monetary Policy",
                utc,
                "America/Sao_Paulo",
                ActualValue: actualSelic,
                PreviousValue: null,
                ForecastValue: null,
                Unit: actualSelic is not null ? "% a.a." : null,
                SourceName: "Banco Central do Brasil (Copom)",
                SourceUrl: "https://www.bcb.gov.br/controleinflacao/comunicadoscopom",
                IngestedAtUtc: ingestedAt));
        }

        return results;
    }

    private static async Task<IReadOnlyList<EconomicCalendarEvent>> FetchBeaIcsAsync(
        HttpClient client,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken ct)
    {
        using var resp = await client.GetAsync("https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics", ct);
        if (!resp.IsSuccessStatusCode)
        {
            return [];
        }

        var ics = await resp.Content.ReadAsStringAsync(ct);
        return ParseIcsEvents(
            ics,
            fromDate,
            toDate,
            idPrefix: "bea",
            countryCode: "US",
            defaultTz: TzNewYork,
            defaultTzId: "America/New_York",
            sourceName: "U.S. BEA",
            sourceUrl: "https://www.bea.gov/news/schedule/full",
            relevantFilter: IsRelevantBeaEvent);
    }

    private static async Task<IReadOnlyList<EconomicCalendarEvent>> FetchBlsIcsAsync(
        HttpClient client,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://www.bls.gov/schedule/news_release/bls.ics");
        req.Headers.TryAddWithoutValidation("User-Agent", "AuroraFX Research contact@aurorafx.org");
        using var resp = await client.SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode)
        {
            return [];
        }

        var ics = await resp.Content.ReadAsStringAsync(ct);
        return ParseIcsEvents(
            ics,
            fromDate,
            toDate,
            idPrefix: "bls",
            countryCode: "US",
            defaultTz: TzNewYork,
            defaultTzId: "America/New_York",
            sourceName: "U.S. BLS",
            sourceUrl: "https://www.bls.gov/schedule/news_release/current_year.htm",
            relevantFilter: IsRelevantBlsEvent);
    }

    private static async Task<IReadOnlyList<EconomicCalendarEvent>> FetchFedFomcAsync(
        HttpClient client,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken ct)
    {
        using var resp = await client.GetAsync("https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", ct);
        if (!resp.IsSuccessStatusCode)
        {
            return [];
        }

        var html = await resp.Content.ReadAsStringAsync(ct);
        return ParseFedFomcHtml(html, fromDate, toDate);
    }

    public static IReadOnlyList<EconomicCalendarEvent> ParseFedFomcHtml(string html, DateOnly fromDate, DateOnly toDate)
    {
        var results = new List<EconomicCalendarEvent>();
        var ingestedAt = DateTimeOffset.UtcNow;

        // Parse panels titled "2025 FOMC Meetings", "2026 FOMC Meetings", "2027 FOMC Meetings"
        var panelMatches = FomcYearPanelRegex().Matches(html);
        for (var i = 0; i < panelMatches.Count; i++)
        {
            if (!int.TryParse(panelMatches[i].Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var year))
            {
                continue;
            }

            var startIdx = panelMatches[i].Index;
            var endIdx = i + 1 < panelMatches.Count ? panelMatches[i + 1].Index : Math.Min(html.Length, startIdx + 12000);
            var block = html[startIdx..endIdx];

            foreach (Match row in FomcMeetingRowRegex().Matches(block))
            {
                var monthRaw = row.Groups[1].Value.Trim();
                var daysRaw = row.Groups[2].Value.Trim().Replace("*", "");
                if (!TryParseFomcDecisionDate(year, monthRaw, daysRaw, out var decisionDate))
                {
                    continue;
                }

                if (decisionDate < fromDate || decisionDate > toDate)
                {
                    continue;
                }

                // Official FOMC rate decision release time: 14:00 America/New_York (DST-aware)
                var utc = LocalToUtc(decisionDate.ToDateTime(new TimeOnly(14, 0)), TzNewYork);
                var hasSep = row.Groups[2].Value.Contains('*');
                var title = hasSep
                    ? $"FOMC Monetary Policy Decision & Economic Projections (Fed)"
                    : $"FOMC Monetary Policy Decision (Federal Reserve)";

                results.Add(new EconomicCalendarEvent(
                    $"fed-fomc:{decisionDate:yyyyMMdd}",
                    title,
                    "US",
                    "Monetary Policy",
                    utc,
                    "America/New_York",
                    ActualValue: null,
                    PreviousValue: null,
                    ForecastValue: null,
                    Unit: "% a.a.",
                    SourceName: "Federal Reserve (FOMC)",
                    SourceUrl: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
                    IngestedAtUtc: ingestedAt));
            }
        }

        return results;
    }

    private static async Task<IReadOnlyList<EconomicCalendarEvent>> FetchEcbCalendarAsync(
        HttpClient client,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken ct)
    {
        using var resp = await client.GetAsync("https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html", ct);
        if (!resp.IsSuccessStatusCode)
        {
            return [];
        }

        var html = await resp.Content.ReadAsStringAsync(ct);
        var results = new List<EconomicCalendarEvent>();
        var ingestedAt = DateTimeOffset.UtcNow;

        // Parse official ECB Governing Council monetary policy decision dates (format: "17/12/2026 Governing Council of the ECB: monetary policy meeting ... (Day 2)")
        var text = HtmlTagRegex().Replace(html, " ");
        text = MultiSpaceRegex().Replace(text, " ");
        foreach (Match m in EcbMonetaryMeetingRegex().Matches(text))
        {
            var rawDate = m.Groups[1].Value.Trim();
            if (!DateOnly.TryParseExact(rawDate, ["dd/MM/yyyy", "d/MM/yyyy", "d MMMM yyyy", "dd MMMM yyyy"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            {
                continue;
            }

            if (date < fromDate || date > toDate)
            {
                continue;
            }

            // Official ECB Monetary Policy Decision time: 14:15 Europe/Berlin (CET/CEST)
            var utc = LocalToUtc(date.ToDateTime(new TimeOnly(14, 15)), TzBerlin);
            results.Add(new EconomicCalendarEvent(
                $"ecb-gc:{date:yyyyMMdd}",
                "ECB Governing Council Monetary Policy Decision",
                "EU",
                "Monetary Policy",
                utc,
                "Europe/Berlin",
                ActualValue: null,
                PreviousValue: null,
                ForecastValue: null,
                Unit: "% a.a.",
                SourceName: "European Central Bank (ECB)",
                SourceUrl: "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html",
                IngestedAtUtc: ingestedAt));
        }

        return results;
    }

    private static async Task<IReadOnlyList<EconomicCalendarEvent>> FetchEurostatCalendarAsync(
        HttpClient client,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken ct)
    {
        using var resp = await client.GetAsync("https://ec.europa.eu/eurostat/news/release-calendar", ct);
        if (!resp.IsSuccessStatusCode)
        {
            return [];
        }

        var html = await resp.Content.ReadAsStringAsync(ct);
        var results = new List<EconomicCalendarEvent>();
        var ingestedAt = DateTimeOffset.UtcNow;

        // Eurostat embeds JSON event objects inside the release calendar page
        foreach (Match m in EurostatEventJsonRegex().Matches(html))
        {
            var dateStr = m.Groups["date"].Value.Trim();
            var title = System.Net.WebUtility.HtmlDecode(m.Groups["title"].Value.Trim());
            if (!DateOnly.TryParseExact(dateStr, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            {
                continue;
            }

            if (date < fromDate || date > toDate || !IsRelevantEurostatEvent(title))
            {
                continue;
            }

            // Official Eurostat Euroindicators release time: 11:00 Europe/Brussels (CET/CEST)
            var utc = LocalToUtc(date.ToDateTime(new TimeOnly(11, 0)), TzBrussels);
            results.Add(new EconomicCalendarEvent(
                $"eurostat:{date:yyyyMMdd}:{ComputeStableHash(title)}",
                title,
                "EU",
                ClassifyCategory(title),
                utc,
                "Europe/Brussels",
                ActualValue: null,
                PreviousValue: null,
                ForecastValue: null,
                Unit: null,
                SourceName: "Eurostat",
                SourceUrl: "https://ec.europa.eu/eurostat/news/release-calendar",
                IngestedAtUtc: ingestedAt));
        }

        return results;
    }

    public static IReadOnlyList<EconomicCalendarEvent> ParseIcsEvents(
        string icsContent,
        DateOnly fromDate,
        DateOnly toDate,
        string idPrefix,
        string countryCode,
        TimeZoneInfo defaultTz,
        string defaultTzId,
        string sourceName,
        string sourceUrl,
        Func<string, bool> relevantFilter)
    {
        // Unfold RFC 5545 folded lines (CRLF/LF followed by single space or tab)
        var unfolded = IcsFoldRegex().Replace(icsContent, string.Empty);
        var lines = unfolded.Split(["\r\n", "\n"], StringSplitOptions.RemoveEmptyEntries);

        var results = new List<EconomicCalendarEvent>();
        var ingestedAt = DateTimeOffset.UtcNow;

        bool inEvent = false;
        string? uid = null;
        string? summary = null;
        string? dtStartLine = null;

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (line.Equals("BEGIN:VEVENT", StringComparison.OrdinalIgnoreCase))
            {
                inEvent = true;
                uid = null;
                summary = null;
                dtStartLine = null;
                continue;
            }

            if (line.Equals("END:VEVENT", StringComparison.OrdinalIgnoreCase))
            {
                if (inEvent && !string.IsNullOrWhiteSpace(summary) && !string.IsNullOrWhiteSpace(dtStartLine))
                {
                    var cleanTitle = UnescapeIcs(summary);
                    if (relevantFilter(cleanTitle) && TryParseIcsDateTime(dtStartLine, defaultTz, out var utc))
                    {
                        var eventDate = DateOnly.FromDateTime(utc.UtcDateTime);
                        if (eventDate >= fromDate && eventDate <= toDate)
                        {
                            var stableId = !string.IsNullOrWhiteSpace(uid)
                                ? $"{idPrefix}:{uid.Trim()}"
                                : $"{idPrefix}:{utc:yyyyMMddHHmm}:{ComputeStableHash(cleanTitle)}";

                            results.Add(new EconomicCalendarEvent(
                                stableId,
                                cleanTitle,
                                countryCode,
                                ClassifyCategory(cleanTitle),
                                utc,
                                defaultTzId,
                                ActualValue: null,
                                PreviousValue: null,
                                ForecastValue: null,
                                Unit: null,
                                SourceName: sourceName,
                                SourceUrl: sourceUrl,
                                IngestedAtUtc: ingestedAt));
                        }
                    }
                }

                inEvent = false;
                continue;
            }

            if (!inEvent)
            {
                continue;
            }

            if (line.StartsWith("UID:", StringComparison.OrdinalIgnoreCase))
            {
                uid = line[4..];
            }
            else if (line.StartsWith("SUMMARY", StringComparison.OrdinalIgnoreCase))
            {
                var colon = line.IndexOf(':');
                if (colon > 0)
                {
                    summary = line[(colon + 1)..];
                }
            }
            else if (line.StartsWith("DTSTART", StringComparison.OrdinalIgnoreCase))
            {
                dtStartLine = line;
            }
        }

        return results;
    }

    public static bool TryParseIcsDateTime(string dtStartLine, TimeZoneInfo defaultTz, out DateTimeOffset utc)
    {
        utc = default;
        var colon = dtStartLine.IndexOf(':');
        if (colon < 0 || colon + 1 >= dtStartLine.Length)
        {
            return false;
        }

        var paramsPart = dtStartLine[..colon];
        var val = dtStartLine[(colon + 1)..].Trim();

        if (val.EndsWith('Z') && DateTime.TryParseExact(val, "yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var utcDt))
        {
            utc = new DateTimeOffset(utcDt, TimeSpan.Zero);
            return true;
        }

        if (DateTime.TryParseExact(val, "yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out var localDt))
        {
            var tz = defaultTz;
            var tzMatch = IcsTzidRegex().Match(paramsPart);
            if (tzMatch.Success)
            {
                tz = TryFindTz(tzMatch.Groups[1].Value) ?? defaultTz;
            }

            utc = LocalToUtc(localDt, tz);
            return true;
        }

        if (DateOnly.TryParseExact(val, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dateOnly))
        {
            utc = LocalToUtc(dateOnly.ToDateTime(new TimeOnly(8, 30)), defaultTz);
            return true;
        }

        return false;
    }

    private static bool TryParseFomcDecisionDate(int year, string monthRaw, string daysRaw, out DateOnly date)
    {
        date = default;
        // Handles "January" + "27-28", or "Apr/May" + "30-1"
        var months = monthRaw.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var targetMonthName = months.Length > 1 ? months[^1].Trim() : months[0].Trim();
        var dayParts = daysRaw.Split('-', StringSplitOptions.RemoveEmptyEntries);
        var decisionDayStr = dayParts.Length > 1 ? dayParts[^1].Trim() : dayParts[0].Trim();

        if (!int.TryParse(decisionDayStr, NumberStyles.None, CultureInfo.InvariantCulture, out var day))
        {
            return false;
        }

        var monthNum = ParseEnglishMonth(targetMonthName);
        if (monthNum is < 1 or > 12 || day < 1 || day > DateTime.DaysInMonth(year, monthNum))
        {
            return false;
        }

        date = new DateOnly(year, monthNum, day);
        return true;
    }

    private static int ParseEnglishMonth(string name) => name.ToLowerInvariant() switch
    {
        "jan" or "january" => 1,
        "feb" or "february" => 2,
        "mar" or "march" => 3,
        "apr" or "april" => 4,
        "may" => 5,
        "jun" or "june" => 6,
        "jul" or "july" => 7,
        "aug" or "august" => 8,
        "sep" or "sept" or "september" => 9,
        "oct" or "october" => 10,
        "nov" or "november" => 11,
        "dec" or "december" => 12,
        _ => 0,
    };

    private static bool IsRelevantBeaEvent(string title)
    {
        var lower = title.ToLowerInvariant();
        return lower.Contains("gross domestic product") ||
               lower.Contains("personal income and outlays") ||
               lower.Contains("international trade") ||
               lower.Contains("international transactions");
    }

    private static bool IsRelevantBlsEvent(string title)
    {
        var lower = title.ToLowerInvariant();
        return lower.Contains("consumer price index") ||
               lower.Contains("producer price index") ||
               lower.Contains("employment situation") ||
               lower.Contains("job openings") ||
               lower.Contains("real earnings") ||
               lower.Contains("import and export price");
    }

    private static bool IsRelevantEurostatEvent(string title)
    {
        var lower = title.ToLowerInvariant();
        return lower.Contains("inflation") ||
               lower.Contains("hicp") ||
               lower.Contains("gdp") ||
               lower.Contains("unemployment") ||
               lower.Contains("industrial production") ||
               lower.Contains("retail trade") ||
               lower.Contains("producer prices");
    }

    public static string ClassifyCategory(string title)
    {
        var lower = title.ToLowerInvariant();
        if (lower.Contains("fomc") || lower.Contains("copom") || lower.Contains("monetary policy") || lower.Contains("governing council") || lower.Contains("selic"))
        {
            return "Monetary Policy";
        }

        if (lower.Contains("price index") || lower.Contains("inflation") || lower.Contains("hicp") || lower.Contains("personal income and outlays") || lower.Contains("pce") || lower.Contains("cpi") || lower.Contains("ppi"))
        {
            return "Inflation";
        }

        if (lower.Contains("gross domestic product") || lower.Contains("gdp") || lower.Contains("pib"))
        {
            return "GDP";
        }

        if (lower.Contains("employment") || lower.Contains("unemployment") || lower.Contains("job openings") || lower.Contains("payroll") || lower.Contains("earnings"))
        {
            return "Labor";
        }

        if (lower.Contains("industrial"))
        {
            return "Industry";
        }

        if (lower.Contains("retail"))
        {
            return "Retail & Services";
        }

        if (lower.Contains("trade") || lower.Contains("transactions"))
        {
            return "Trade";
        }

        return "Macroeconomic";
    }

    private static DateTimeOffset LocalToUtc(DateTime localUnkind, TimeZoneInfo tz)
    {
        var unspecified = DateTime.SpecifyKind(localUnkind, DateTimeKind.Unspecified);
        var offset = tz.GetUtcOffset(unspecified);
        return new DateTimeOffset(unspecified, offset).ToUniversalTime();
    }

    private static TimeZoneInfo ResolveTz(string ianaId, string windowsId, int fallbackOffsetHours) =>
        TryFindTz(ianaId) ?? TryFindTz(windowsId) ??
        TimeZoneInfo.CreateCustomTimeZone(ianaId, TimeSpan.FromHours(fallbackOffsetHours), ianaId, ianaId);

    private static TimeZoneInfo? TryFindTz(string id)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(id.Trim('"'));
        }
        catch
        {
            return null;
        }
    }

    private static string UnescapeIcs(string value) =>
        value.Replace("\\,", ",").Replace("\\;", ";").Replace("\\n", " ").Replace("\\\\", "\\").Trim();

    private static string ComputeStableHash(string input)
    {
        var bytes = System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(input.ToLowerInvariant()));
        return Convert.ToHexString(bytes.AsSpan(0, 6)).ToLowerInvariant();
    }

    [GeneratedRegex(@"(\d{1,2},\d{2})%\s*a\.a\.", RegexOptions.IgnoreCase)]
    private static partial Regex CopomRateRegex();

    [GeneratedRegex(@"\r?\n[ \t]")]
    private static partial Regex IcsFoldRegex();

    [GeneratedRegex(@"TZID=([^:;]+)", RegexOptions.IgnoreCase)]
    private static partial Regex IcsTzidRegex();

    [GeneratedRegex(@"(202[5-8])\s+FOMC\s+Meetings", RegexOptions.IgnoreCase)]
    private static partial Regex FomcYearPanelRegex();

    [GeneratedRegex(@"fomc-meeting__month[^>]*>\s*<strong>([^<]+)</strong>[\s\S]{0,250}?fomc-meeting__date[^>]*>([^<]+)<", RegexOptions.IgnoreCase)]
    private static partial Regex FomcMeetingRowRegex();

    [GeneratedRegex(@"<[^>]+>")]
    private static partial Regex HtmlTagRegex();

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiSpaceRegex();

    [GeneratedRegex(@"(\d{2}/\d{2}/202[5-8])\s+Governing Council of the ECB:\s*monetary policy meeting[^.]{0,120}\(Day 2\)", RegexOptions.IgnoreCase)]
    private static partial Regex EcbMonetaryMeetingRegex();

    [GeneratedRegex(@"""title""\s*:\s*""(?<title>[^""]+)""[\s\S]{0,200}?""start""\s*:\s*""(?<date>\d{4}-\d{2}-\d{2})", RegexOptions.IgnoreCase)]
    private static partial Regex EurostatEventJsonRegex();
}
