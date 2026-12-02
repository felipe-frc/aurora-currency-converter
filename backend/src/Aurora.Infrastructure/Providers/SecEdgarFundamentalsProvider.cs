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
    string Form);

public sealed record SecCompanyFundamentals(
    string Symbol,
    string Cik,
    string EntityName,
    DateTimeOffset FetchedAtUtc,
    string Provider,
    string Attribution,
    string SourceUrl,
    IReadOnlyList<SecFundamentalMetric> Metrics);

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

    private static readonly (string[] Tags, string Pt, string En, string Unit)[] DesiredMetrics =
    [
        (["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"], "Receita Total", "Total Revenue", "USD"),
        (["NetIncomeLoss"], "Lucro Líquido", "Net Income", "USD"),
        (["Assets"], "Ativos Totais", "Total Assets", "USD"),
        (["Liabilities"], "Passivos Totais", "Total Liabilities", "USD"),
        (["StockholdersEquity"], "Patrimônio Líquido", "Stockholders' Equity", "USD"),
        (["EarningsPerShareBasic"], "Lucro por Ação (LPA Básico)", "Basic EPS", "USD/share"),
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
            $"sec-edgar:facts:{normalized}",
            TimeSpan.FromHours(12),
            async ct => await FetchFromSecAsync(normalized, cik, ct),
            cancellationToken)!;
    }

    private async Task<SecCompanyFundamentals> FetchFromSecAsync(string symbol, string cik, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        using var response = await _httpClient.GetAsync($"api/xbrl/companyfacts/CIK{cik}.json", ct);
        if (!response.IsSuccessStatusCode)
        {
            sw.Stop();
            _telemetry.RecordProviderCall("sec-edgar", $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException("SEC EDGAR", ExternalProviderErrorCode.UpstreamUnavailable, $"SEC EDGAR returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
        }

        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
        var entityName = doc.RootElement.TryGetProperty("entityName", out var en) ? en.GetString() ?? symbol : symbol;
        var metrics = new List<SecFundamentalMetric>();

        if (doc.RootElement.TryGetProperty("facts", out var factsEl) &&
            factsEl.TryGetProperty("us-gaap", out var gaapEl))
        {
            foreach (var (tags, pt, enLabel, unit) in DesiredMetrics)
            {
                SecFundamentalMetric? best = null;
                foreach (var tag in tags)
                {
                    if (!gaapEl.TryGetProperty(tag, out var tagEl) ||
                        !tagEl.TryGetProperty("units", out var unitsEl))
                    {
                        continue;
                    }

                    var unitKey = unit == "USD/share" ? "USD/shares" : "USD";
                    if (!unitsEl.TryGetProperty(unitKey, out var arrEl) || arrEl.ValueKind != JsonValueKind.Array)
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
                        if (string.IsNullOrWhiteSpace(end) ||
                            !entry.TryGetProperty("val", out var vEl) ||
                            vEl.ValueKind != JsonValueKind.Number ||
                            !vEl.TryGetDecimal(out var val))
                        {
                            continue;
                        }

                        if (best is null || string.CompareOrdinal(end, best.EndDate) > 0)
                        {
                            best = new SecFundamentalMetric(tag, pt, enLabel, unit, val, end, fp, form);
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

        sw.Stop();
        _telemetry.RecordProviderCall("sec-edgar", "ok", sw.Elapsed.TotalMilliseconds);

        return new SecCompanyFundamentals(
            symbol,
            cik,
            entityName,
            DateTimeOffset.UtcNow,
            "SEC EDGAR",
            AttributionText,
            $"https://www.sec.gov/edgar/browse/?CIK={cik}",
            metrics);
    }
}
