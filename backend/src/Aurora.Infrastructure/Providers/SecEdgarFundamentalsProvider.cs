using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Aurora.Application.Abstractions;

namespace Aurora.Infrastructure.Providers;

public sealed record SecFundamentalMetric(
    string Tag,
    string LabelPtBr,
    string LabelEnUs,
    string Unit,
    decimal Value,
    string EndDate,
    string FiscalPeriod,
    string Form,
    int? FiscalYear = null);

public sealed record SecAnnualHistoryRow(
    int FiscalYear,
    string EndDate,
    string Form,
    decimal? Revenue,
    decimal? OperatingIncome,
    decimal? NetIncome,
    decimal? TotalAssets,
    decimal? TotalLiabilities,
    decimal? StockholdersEquity);

public sealed record SecCompanyFundamentals(
    string Symbol,
    string Cik,
    string EntityName,
    DateTimeOffset FetchedAtUtc,
    string Provider,
    string Attribution,
    string SourceUrl,
    IReadOnlyList<SecFundamentalMetric> Metrics,
    IReadOnlyList<SecAnnualHistoryRow>? AnnualHistory = null,
    string? MethodologyNote = null);

public sealed class SecEdgarFundamentalsProvider
{
    private const string AttributionText = "Source: U.S. SEC EDGAR — Company Facts XBRL (Public Domain)";

    private static readonly IReadOnlyDictionary<string, string> KnownCiks = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["AAPL"] = "0000320193",
        ["MSFT"] = "0000789019",
        ["NVDA"] = "0001045810",
        ["AMZN"] = "0001018724",
        ["GOOGL"] = "0001652044",
        ["META"] = "0001326801",
        ["JPM"] = "0000019617",
        ["TSLA"] = "0001318605",
        ["V"] = "0001403161",
        ["BRK-B"] = "0001067983",
    };

    private static readonly (string Key, string[] Tags, string Pt, string En, string Unit, bool IsDuration)[] DesiredMetrics =
    [
        ("revenue", ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet", "InterestAndDividendIncomeOperating"], "Receita Total", "Total Revenue", "USD", true),
        ("operatingIncome", ["OperatingIncomeLoss"], "Resultado Operacional (EBIT)", "Operating Income (EBIT)", "USD", true),
        ("netIncome", ["NetIncomeLoss"], "Lucro Líquido", "Net Income", "USD", true),
        ("assets", ["Assets"], "Ativos Totais", "Total Assets", "USD", false),
        ("liabilities", ["Liabilities"], "Passivos Totais", "Total Liabilities", "USD", false),
        ("equity", ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"], "Patrimônio Líquido", "Stockholders' Equity", "USD", false),
        ("eps", ["EarningsPerShareBasic"], "Lucro por Ação (LPA Básico)", "Basic EPS", "USD/share", true),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialCache _cache;
    private readonly IFinancialTelemetry _telemetry;

    public SecEdgarFundamentalsProvider(
        HttpClient httpClient,
        IFinancialCache cache,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _cache = cache;
        _telemetry = telemetry;
    }

    public static IReadOnlyCollection<string> SupportedSymbols => KnownCiks.Keys.ToArray();

    public Task<SecCompanyFundamentals?> GetCompanyFundamentalsAsync(string symbol, CancellationToken cancellationToken)
    {
        var normalized = (symbol ?? string.Empty).Trim().ToUpperInvariant();
        if (!KnownCiks.TryGetValue(normalized, out var cik))
        {
            return Task.FromResult<SecCompanyFundamentals?>(null);
        }

        return _cache.GetOrCreateAsync<SecCompanyFundamentals>(
            $"sec-edgar:facts:v2:{normalized}",
            TimeSpan.FromHours(12),
            async ct => await FetchFromSecAsync(normalized, cik, ct),
            cancellationToken)!;
    }

    private async Task<SecCompanyFundamentals> FetchFromSecAsync(string symbol, string cik, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            using var response = await _httpClient.GetAsync($"api/xbrl/companyfacts/CIK{cik}.json", ct);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall("sec-edgar", $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(
                    "SEC EDGAR",
                    ExternalProviderErrorCode.UpstreamUnavailable,
                    $"SEC EDGAR returned HTTP {(int)response.StatusCode}.",
                    (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
            var parsed = ParseCompanyFacts(doc.RootElement, symbol, cik);

            sw.Stop();
            _telemetry.RecordProviderCall("sec-edgar", "ok", sw.Elapsed.TotalMilliseconds);
            return parsed;
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not ExternalProviderException && !ct.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall("sec-edgar", "error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException("SEC EDGAR", ExternalProviderErrorCode.UpstreamUnavailable, "SEC EDGAR request failed.", null, ex);
        }
    }

    public static SecCompanyFundamentals ParseCompanyFacts(JsonElement root, string symbol, string cik)
    {
        var entityName = root.TryGetProperty("entityName", out var en) ? en.GetString() ?? symbol : symbol;
        var metrics = new List<SecFundamentalMetric>();
        var annualByYear = new Dictionary<int, (string EndDate, Dictionary<string, decimal> Values)>();

        if (root.TryGetProperty("facts", out var factsEl) &&
            factsEl.TryGetProperty("us-gaap", out var gaapEl))
        {
            foreach (var (key, tags, pt, enLabel, unit, isDuration) in DesiredMetrics)
            {
                SecFundamentalMetric? best = null;
                var unitKey = unit == "USD/share" ? "USD/shares" : "USD";

                foreach (var tag in tags)
                {
                    if (!gaapEl.TryGetProperty(tag, out var tagEl) ||
                        !tagEl.TryGetProperty("units", out var unitsEl) ||
                        !unitsEl.TryGetProperty(unitKey, out var arrEl) ||
                        arrEl.ValueKind != JsonValueKind.Array)
                    {
                        continue;
                    }

                    foreach (var entry in arrEl.EnumerateArray())
                    {
                        var form = entry.TryGetProperty("form", out var fEl) ? fEl.GetString() : null;
                        if (form is not ("10-K" or "10-Q"))
                        {
                            continue;
                        }

                        var end = entry.TryGetProperty("end", out var eEl) ? eEl.GetString() : null;
                        var fp = entry.TryGetProperty("fp", out var fpEl) ? fpEl.GetString() ?? "" : "";
                        int? fy = entry.TryGetProperty("fy", out var fyEl) && fyEl.ValueKind == JsonValueKind.Number && fyEl.TryGetInt32(out var fyInt)
                            ? fyInt
                            : null;
                        var filed = entry.TryGetProperty("filed", out var fiEl) ? fiEl.GetString() ?? "" : "";

                        if (string.IsNullOrWhiteSpace(end) ||
                            !entry.TryGetProperty("val", out var vEl) ||
                            vEl.ValueKind != JsonValueKind.Number ||
                            !vEl.TryGetDecimal(out var val))
                        {
                            continue;
                        }

                        // For duration flow items (Revenue/Net Income), ensure annual 10-K entries represent ~12 months (avoid 3M comparative sub-rows inside a 10-K)
                        var isFullAnnual10K = form == "10-K" && fp == "FY";
                        if (isDuration && isFullAnnual10K &&
                            entry.TryGetProperty("start", out var sEl) &&
                            DateOnly.TryParseExact(sEl.GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var startD) &&
                            DateOnly.TryParseExact(end, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var endD))
                        {
                            var spanDays = endD.DayNumber - startD.DayNumber;
                            if (spanDays < 300 || spanDays > 400)
                            {
                                continue;
                            }
                        }

                        if (isFullAnnual10K && fy.HasValue && key != "eps")
                        {
                            if (!annualByYear.TryGetValue(fy.Value, out var bucket))
                            {
                                bucket = (end, new Dictionary<string, decimal>(StringComparer.Ordinal));
                                annualByYear[fy.Value] = bucket;
                            }

                            if (!bucket.Values.ContainsKey(key) || string.CompareOrdinal(end, bucket.EndDate) >= 0)
                            {
                                bucket.Values[key] = val;
                                if (string.CompareOrdinal(end, bucket.EndDate) > 0)
                                {
                                    annualByYear[fy.Value] = (end, bucket.Values);
                                }
                            }
                        }

                        // Prefer most recent 10-K/10-Q; if same EndDate, prefer 10-K over 10-Q or newer filing
                        var isBetter = best is null ||
                                       string.CompareOrdinal(end, best.EndDate) > 0 ||
                                       (string.Equals(end, best.EndDate, StringComparison.Ordinal) && form == "10-K" && best.Form != "10-K");

                        if (isBetter)
                        {
                            best = new SecFundamentalMetric(tag, pt, enLabel, unit, val, end, fp, form, fy);
                        }
                    }

                    if (best is not null)
                    {
                        break;
                    }
                }

                if (best is not null)
                {
                    metrics.Add(best);
                }
            }
        }

        var annualHistory = annualByYear
            .OrderByDescending(kv => kv.Key)
            .Take(4)
            .Select(kv => new SecAnnualHistoryRow(
                kv.Key,
                kv.Value.EndDate,
                "10-K",
                kv.Value.Values.TryGetValue("revenue", out var rev) ? rev : null,
                kv.Value.Values.TryGetValue("operatingIncome", out var ebit) ? ebit : null,
                kv.Value.Values.TryGetValue("netIncome", out var ni) ? ni : null,
                kv.Value.Values.TryGetValue("assets", out var assets) ? assets : null,
                kv.Value.Values.TryGetValue("liabilities", out var liab) ? liab : null,
                kv.Value.Values.TryGetValue("equity", out var eq) ? eq : null))
            .ToArray();

        return new SecCompanyFundamentals(
            symbol,
            cik,
            entityName,
            DateTimeOffset.UtcNow,
            "SEC EDGAR",
            AttributionText,
            $"https://www.sec.gov/edgar/browse/?CIK={cik}",
            metrics,
            annualHistory,
            "US-GAAP XBRL accounting facts sourced directly from SEC EDGAR 10-K/10-Q filings. Tag taxonomies may differ across sectors (e.g., banks vs. technology issuers); compare with context and official SEC filings.");
    }
}
