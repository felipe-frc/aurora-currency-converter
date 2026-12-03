using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Providers;

/// <summary>
/// Official World Bank Commodity Markets ("Pink Sheet") monthly average prices provider (CC BY 4.0).
/// Parses the official CMO-Historical-Data-Monthly.xlsx workbook using native .NET ZipArchive + XDocument.
/// All observations are explicitly tagged as MonthlyAverage (never real-time spot quotes).
/// </summary>
public sealed partial class WorldBankPinkSheetCommodityProvider : ICommodityProvider
{
    private const string AttributionText = "Source: World Bank Commodity Markets Outlook — Pink Sheet (CC BY 4.0)";
    private const string ProviderDisplayName = "World Bank Pink Sheet";
    private const string DefaultWorkbookUrl = "https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx";
    private const string LandingPageUrl = "https://www.worldbank.org/en/research/commodity-markets";

    private sealed record PinkSheetMapping(
        CommoditySeriesDescriptor Descriptor,
        string HeaderMatch);

    private static readonly IReadOnlyList<PinkSheetMapping> Mappings =
    [
        new(
            new("WB_GOLD", "CMDTY:GLOBAL:GOLD", "GOLD", "Ouro (Média Mensal — World Bank)", "Gold (Monthly Average — World Bank)", "Metals", "USD/onça troy", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Gold"),
        new(
            new("WB_SILVER", "CMDTY:GLOBAL:SILVER", "SILVER", "Prata (Média Mensal — World Bank)", "Silver (Monthly Average — World Bank)", "Metals", "USD/onça troy", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Silver"),
        new(
            new("WB_COPPER", "CMDTY:GLOBAL:COPPER", "COPPER", "Cobre (Média Mensal — World Bank)", "Copper (Monthly Average — World Bank)", "Metals", "USD/tonelada métrica", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Copper"),
        new(
            new("WB_IRON_ORE", "CMDTY:GLOBAL:IRON_ORE", "IRON_ORE", "Minério de Ferro 62% Fe CFR China (Média Mensal — World Bank)", "Iron Ore 62% Fe CFR China (Monthly Average — World Bank)", "Metals", "USD/dmt", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Iron ore, cfr spot"),
        new(
            new("WB_COFFEE_ARABICA", "CMDTY:GLOBAL:COFFEE_ARABICA", "COFFEE_ARABIC", "Café Arábica (Média Mensal — World Bank)", "Coffee Arabica (Monthly Average — World Bank)", "Agriculture", "USD/kg", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Coffee, Arabica"),
        new(
            new("WB_SOYBEANS", "CMDTY:GLOBAL:SOYBEANS", "SOYBEANS", "Soja (Média Mensal — World Bank)", "Soybeans (Monthly Average — World Bank)", "Agriculture", "USD/tonelada métrica", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Soybeans"),
        new(
            new("WB_MAIZE", "CMDTY:GLOBAL:MAIZE", "MAIZE", "Milho (Média Mensal — World Bank)", "Maize / Corn (Monthly Average — World Bank)", "Agriculture", "USD/tonelada métrica", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Maize"),
        new(
            new("WB_WHEAT_HRW", "CMDTY:GLOBAL:WHEAT_HRW", "WHEAT_US_HRW", "Trigo US HRW (Média Mensal — World Bank)", "Wheat US HRW (Monthly Average — World Bank)", "Agriculture", "USD/tonelada métrica", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Wheat, US HRW"),
        new(
            new("WB_SUGAR_WORLD", "CMDTY:GLOBAL:SUGAR_WORLD", "SUGAR_WLD", "Açúcar Mundial (Média Mensal — World Bank)", "Sugar World (Monthly Average — World Bank)", "Agriculture", "USD/kg", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Sugar, world"),
        new(
            new("WB_COTTON", "CMDTY:GLOBAL:COTTON", "COTTON_A_INDX", "Algodão Índice A (Média Mensal — World Bank)", "Cotton A Index (Monthly Average — World Bank)", "Agriculture", "USD/kg", "USD", "MonthlyAverage", DataGranularity.Monthly, ProviderDisplayName, AttributionText),
            "Cotton, A Index"),
    ];

    private readonly HttpClient _httpClient;
    private readonly IFinancialCache _cache;
    private readonly IFinancialTelemetry _telemetry;

    public WorldBankPinkSheetCommodityProvider(
        HttpClient httpClient,
        IFinancialCache cache,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _cache = cache;
        _telemetry = telemetry;
    }

    public string ProviderSlug => "world-bank-pink-sheet";
    public bool IsEnabled => true;
    public IReadOnlyCollection<CommoditySeriesDescriptor> SupportedSeries => Mappings.Select(m => m.Descriptor).ToArray();

    public ProviderGovernanceInfo GovernanceInfo => new(
        ProviderSlug,
        ProviderDisplayName,
        "commodities",
        ProviderOperationalState.Active,
        RequiresApiKey: false,
        AllowsPublicDisplay: true,
        AllowsRedistribution: true,
        LicenseSummary: "CC BY 4.0 — World Bank Commodity Markets (Pink Sheet, médias mensais oficiais)",
        AttributionText: AttributionText,
        DocumentationUrl: LandingPageUrl,
        RateLimitSummary: "Planilha mensal oficial sem chave; cache de 12h em Redis/PostgreSQL",
        UnavailabilityReason: null);

    public async Task<IReadOnlyList<CommodityObservation>> FetchObservationsAsync(
        string commodityCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var mapping = Mappings.FirstOrDefault(m =>
            string.Equals(m.Descriptor.CommodityCode, commodityCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UnsupportedSymbol, $"Unsupported World Bank Pink Sheet series: {commodityCode}");

        var allSeries = await _cache.GetOrCreateAsync(
            "wb-pink-sheet:monthly:v1",
            TimeSpan.FromHours(12),
            FetchAndParseWorkbookAsync,
            cancellationToken);

        if (!allSeries.TryGetValue(mapping.Descriptor.CommodityCode, out var points) || points.Count == 0)
        {
            return [];
        }

        var ingestedAt = DateTimeOffset.UtcNow;
        var d = mapping.Descriptor;
        return points
            .Where(p => p.Date >= fromDate && p.Date <= toDate)
            .Select(p => new CommodityObservation(
                d.CommodityCode,
                d.CanonicalId,
                d.NamePtBr,
                d.NameEnUs,
                d.Category,
                d.Unit,
                d.Currency,
                d.PriceType,
                d.Frequency,
                p.Value,
                p.Date,
                ingestedAt,
                d.Provider,
                d.Attribution))
            .ToArray();
    }

    private async Task<Dictionary<string, List<PinkSheetPoint>>> FetchAndParseWorkbookAsync(CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            var workbookUrl = await ResolveWorkbookUrlAsync(ct);
            using var response = await _httpClient.GetAsync(workbookUrl, ct);
            if (!response.IsSuccessStatusCode)
            {
                sw.Stop();
                _telemetry.RecordProviderCall(ProviderSlug, $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
                throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, $"World Bank Pink Sheet download returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
            }

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var ms = new MemoryStream();
            await stream.CopyToAsync(ms, ct);
            ms.Position = 0;

            var parsed = ParseWorkbook(ms);
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "ok", sw.Elapsed.TotalMilliseconds);
            return parsed;
        }
        catch (ExternalProviderException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not ExternalProviderException && !ct.IsCancellationRequested)
        {
            sw.Stop();
            _telemetry.RecordProviderCall(ProviderSlug, "error", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException(ProviderDisplayName, ExternalProviderErrorCode.UpstreamUnavailable, "World Bank Pink Sheet fetch failed.", null, ex);
        }
    }

    private async Task<string> ResolveWorkbookUrlAsync(CancellationToken ct)
    {
        try
        {
            using var resp = await _httpClient.GetAsync(LandingPageUrl, ct);
            if (resp.IsSuccessStatusCode)
            {
                var html = await resp.Content.ReadAsStringAsync(ct);
                var match = MonthlyXlsxLinkRegex().Match(html);
                if (match.Success)
                {
                    return match.Value;
                }
            }
        }
        catch
        {
            // Fall back to latest verified official World Bank URL
        }

        return DefaultWorkbookUrl;
    }

    public static Dictionary<string, List<PinkSheetPoint>> ParseWorkbook(Stream xlsxStream)
    {
        using var zip = new ZipArchive(xlsxStream, ZipArchiveMode.Read, leaveOpen: true);
        var ns = XNamespace.Get("http://schemas.openxmlformats.org/spreadsheetml/2006/main");

        var sharedStrings = new List<string>();
        var ssEntry = zip.GetEntry("xl/sharedStrings.xml");
        if (ssEntry is not null)
        {
            using var ssStream = ssEntry.Open();
            var ssDoc = XDocument.Load(ssStream);
            foreach (var si in ssDoc.Descendants(ns + "si"))
            {
                var text = string.Concat(si.Descendants(ns + "t").Select(t => t.Value));
                sharedStrings.Add(text);
            }
        }

        // Locate "Monthly Prices" sheet path (usually sheet2.xml)
        var sheetEntry = ResolveMonthlyPricesSheetEntry(zip, ns)
            ?? zip.GetEntry("xl/worksheets/sheet2.xml")
            ?? throw new InvalidOperationException("World Bank Pink Sheet Monthly Prices worksheet not found.");

        using var sheetStream = sheetEntry.Open();
        var sheetDoc = XDocument.Load(sheetStream);
        var rows = sheetDoc.Descendants(ns + "row").ToList();

        // Map column letters -> target commodity codes from header row (row containing "Gold" / "Soybeans")
        var colToCode = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var headerRowIndex = -1;

        for (var i = 0; i < Math.Min(15, rows.Count); i++)
        {
            var rowCells = ReadRowCells(rows[i], ns, sharedStrings);
            var matched = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var (col, val) in rowCells)
            {
                var trimmed = val.Trim();
                foreach (var m in Mappings)
                {
                    if (string.Equals(trimmed, m.HeaderMatch, StringComparison.OrdinalIgnoreCase))
                    {
                        matched[col] = m.Descriptor.CommodityCode;
                    }
                }
            }

            if (matched.Count >= 5)
            {
                colToCode = matched;
                headerRowIndex = i;
                break;
            }
        }

        var result = Mappings.ToDictionary(m => m.Descriptor.CommodityCode, _ => new List<PinkSheetPoint>(), StringComparer.OrdinalIgnoreCase);
        if (headerRowIndex < 0 || colToCode.Count == 0)
        {
            return result;
        }

        // Only retain recent 15 years to keep cache compact and queries fast
        var minYear = DateTime.UtcNow.Year - 15;

        for (var i = headerRowIndex + 1; i < rows.Count; i++)
        {
            var rowCells = ReadRowCells(rows[i], ns, sharedStrings);
            if (!rowCells.TryGetValue("A", out var periodRaw) || !TryParsePinkSheetMonth(periodRaw, out var refDate))
            {
                continue;
            }

            if (refDate.Year < minYear)
            {
                continue;
            }

            foreach (var (col, code) in colToCode)
            {
                // Only the current 62% Fe CFR China specification belongs to this series.
                // Earlier annual-contract dmtu quotations are not interchangeable with USD/dmt.
                if (code == "WB_IRON_ORE" && refDate < new DateOnly(2008, 12, 1)) continue;
                if (!rowCells.TryGetValue(col, out var rawVal) || string.IsNullOrWhiteSpace(rawVal))
                {
                    continue;
                }

                if (decimal.TryParse(rawVal.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var numVal) && numVal > 0m)
                {
                    result[code].Add(new PinkSheetPoint(refDate, decimal.Round(numVal, 6, MidpointRounding.ToEven)));
                }
            }
        }

        return result;
    }

    private static ZipArchiveEntry? ResolveMonthlyPricesSheetEntry(ZipArchive zip, XNamespace ns)
    {
        var wbEntry = zip.GetEntry("xl/workbook.xml");
        var relsEntry = zip.GetEntry("xl/_rels/workbook.xml.rels");
        if (wbEntry is null || relsEntry is null)
        {
            return null;
        }

        using var wbStream = wbEntry.Open();
        var wbDoc = XDocument.Load(wbStream);
        var relNs = XNamespace.Get("http://schemas.openxmlformats.org/officeDocument/2006/relationships");
        var targetRelId = wbDoc.Descendants(ns + "sheet")
            .FirstOrDefault(s => string.Equals(s.Attribute("name")?.Value, "Monthly Prices", StringComparison.OrdinalIgnoreCase))
            ?.Attribute(relNs + "id")?.Value;

        if (string.IsNullOrWhiteSpace(targetRelId))
        {
            return null;
        }

        using var relsStream = relsEntry.Open();
        var relsDoc = XDocument.Load(relsStream);
        var pkgNs = XNamespace.Get("http://schemas.openxmlformats.org/package/2006/relationships");
        var target = relsDoc.Descendants(pkgNs + "Relationship")
            .FirstOrDefault(r => string.Equals(r.Attribute("Id")?.Value, targetRelId, StringComparison.Ordinal))
            ?.Attribute("Target")?.Value;

        if (string.IsNullOrWhiteSpace(target))
        {
            return null;
        }

        var normalized = target.StartsWith("xl/", StringComparison.OrdinalIgnoreCase)
            ? target
            : $"xl/{target.TrimStart('/')}";
        return zip.GetEntry(normalized);
    }

    private static Dictionary<string, string> ReadRowCells(XElement row, XNamespace ns, List<string> sharedStrings)
    {
        var cells = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var c in row.Elements(ns + "c"))
        {
            var cellRef = c.Attribute("r")?.Value;
            if (string.IsNullOrWhiteSpace(cellRef))
            {
                continue;
            }

            var col = ExtractColumnLetters(cellRef);
            var type = c.Attribute("t")?.Value;
            if (type == "inlineStr")
            {
                cells[col] = string.Concat(c.Descendants(ns + "t").Select(t => t.Value));
                continue;
            }
            var raw = c.Element(ns + "v")?.Value;
            if (raw is null)
            {
                continue;
            }

            if (type == "s" && int.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var idx) &&
                idx >= 0 && idx < sharedStrings.Count)
            {
                cells[col] = sharedStrings[idx];
            }
            else
            {
                cells[col] = raw;
            }
        }

        return cells;
    }

    private static string ExtractColumnLetters(string cellRef)
    {
        var i = 0;
        while (i < cellRef.Length && char.IsLetter(cellRef[i]))
        {
            i++;
        }

        return cellRef[..i];
    }

    public static bool TryParsePinkSheetMonth(string raw, out DateOnly date)
    {
        date = default;
        var trimmed = raw.Trim();
        if (trimmed.Length == 7 && trimmed[4] == 'M' &&
            int.TryParse(trimmed[..4], NumberStyles.None, CultureInfo.InvariantCulture, out var year) &&
            int.TryParse(trimmed[5..], NumberStyles.None, CultureInfo.InvariantCulture, out var month) &&
            year is >= 1960 and <= 2100 &&
            month is >= 1 and <= 12)
        {
            date = new DateOnly(year, month, 1);
            return true;
        }

        return false;
    }

    [GeneratedRegex(@"https://thedocs\.worldbank\.org/[^""'\s<>]+CMO-Historical-Data-Monthly\.xlsx", RegexOptions.IgnoreCase)]
    private static partial Regex MonthlyXlsxLinkRegex();

    public sealed record PinkSheetPoint(DateOnly Date, decimal Value);
}
