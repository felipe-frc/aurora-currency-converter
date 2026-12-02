using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Text;
using Aurora.Application.Abstractions;

namespace Aurora.Infrastructure.Providers;

public sealed record CvmCompanySummary(
    string CvmCode,
    string Cnpj,
    string LegalName,
    string Sector,
    string Status,
    string RegistrationCategory,
    string SourceUrl,
    string Attribution,
    string TradingMarkets = "");

public sealed record CvmFinancialPeriod(
    string ReferenceDate,
    string DocumentType,
    string StatementScope,
    int Version,
    string Currency,
    string OriginalScale,
    decimal? Revenue,
    decimal? OperatingIncome,
    decimal? NetIncome,
    decimal? TotalAssets,
    decimal? TotalLiabilities,
    decimal? ShareholdersEquity,
    decimal? NetMarginPercent,
    decimal? RoePercent,
    decimal? DebtToAssetsPercent);

public sealed record CvmCompanyFundamentals(
    string CvmCode,
    string Cnpj,
    string LegalName,
    string Sector,
    string TradingMarkets,
    string RegistrationCategory,
    DateTimeOffset FetchedAtUtc,
    string Provider,
    string Attribution,
    string SourceUrl,
    string MethodologyNote,
    IReadOnlyList<CvmFinancialPeriod> Periods);

/// <summary>
/// Official CVM Open Data provider:
/// 1) Deduplicated active issuer catalog (cad_cia_aberta.csv) grouped by canonical (CD_CVM, CNPJ_CIA).
/// 2) Official DFP (annual) and ITR (quarterly) accounting statements parsed from official CVM ZIP datasets.
/// Never computes price-dependent ratios when licensed equity price feeds are absent.
/// </summary>
public sealed class CvmFundamentalsProvider
{
    private const string AttributionText = "Fonte: CVM — Portal de Dados Abertos (Cadastro, DFP e ITR Oficiais)";
    private static readonly CompareInfo PtCompare = CultureInfo.GetCultureInfo("pt-BR").CompareInfo;

    private readonly HttpClient _httpClient;
    private readonly IFinancialCache _cache;
    private readonly IFinancialTelemetry _telemetry;

    public CvmFundamentalsProvider(
        HttpClient httpClient,
        IFinancialCache cache,
        IFinancialTelemetry telemetry)
    {
        _httpClient = httpClient;
        _cache = cache;
        _telemetry = telemetry;
    }

    public async Task<IReadOnlyList<CvmCompanySummary>> SearchCompaniesAsync(
        string? query,
        int limit,
        CancellationToken cancellationToken)
    {
        var catalog = await _cache.GetOrCreateAsync(
            "cvm:cia-aberta:catalog:v2",
            TimeSpan.FromHours(24),
            FetchCatalogAsync,
            cancellationToken);

        var q = (query ?? string.Empty).Trim();
        var clamped = Math.Clamp(limit, 1, 50);

        IEnumerable<CvmCompanySummary> filtered = catalog;
        if (!string.IsNullOrEmpty(q))
        {
            var normalizedCodeQuery = NormalizeCvmCode(q);
            filtered = catalog.Where(c =>
                ContainsAccentInsensitive(c.LegalName, q) ||
                c.Cnpj.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                ContainsAccentInsensitive(c.Sector, q) ||
                NormalizeCvmCode(c.CvmCode).Equals(normalizedCodeQuery, StringComparison.OrdinalIgnoreCase));
        }

        return filtered.Take(clamped).ToArray();
    }

    public async Task<CvmCompanyFundamentals?> GetCompanyFundamentalsAsync(
        string cvmCodeInput,
        CancellationToken cancellationToken)
    {
        var normalizedCode = NormalizeCvmCode(cvmCodeInput);
        if (string.IsNullOrWhiteSpace(normalizedCode))
        {
            return null;
        }

        var catalog = await _cache.GetOrCreateAsync(
            "cvm:cia-aberta:catalog:v2",
            TimeSpan.FromHours(24),
            FetchCatalogAsync,
            cancellationToken);

        var company = catalog.FirstOrDefault(c =>
            NormalizeCvmCode(c.CvmCode).Equals(normalizedCode, StringComparison.OrdinalIgnoreCase));
        if (company is null)
        {
            return null;
        }

        var cacheKey = $"cvm:fundamentals:v1:{normalizedCode}";
        return await _cache.GetOrCreateAsync(
            cacheKey,
            TimeSpan.FromHours(24),
            ct => FetchCompanyFundamentalsAsync(company, normalizedCode, ct),
            cancellationToken);
    }

    private async Task<IReadOnlyList<CvmCompanySummary>> FetchCatalogAsync(CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        using var response = await _httpClient.GetAsync("dados/CIA_ABERTA/CAD/DADOS/cad_cia_aberta.csv", ct);
        if (!response.IsSuccessStatusCode)
        {
            sw.Stop();
            _telemetry.RecordProviderCall("cvm-open-data", $"http_{(int)response.StatusCode}", sw.Elapsed.TotalMilliseconds);
            throw new ExternalProviderException("CVM Dados Abertos", ExternalProviderErrorCode.UpstreamUnavailable, $"CVM returned HTTP {(int)response.StatusCode}.", (int)response.StatusCode);
        }

        var bytes = await response.Content.ReadAsByteArrayAsync(ct);
        var text = Encoding.Latin1.GetString(bytes);
        var deduped = ParseAndDeduplicateCatalog(text);

        sw.Stop();
        _telemetry.RecordProviderCall("cvm-open-data", "ok", sw.Elapsed.TotalMilliseconds);
        return deduped;
    }

    public static IReadOnlyList<CvmCompanySummary> ParseAndDeduplicateCatalog(string csvText)
    {
        var lines = csvText.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
        if (lines.Length < 2)
        {
            return [];
        }

        var header = lines[0].Trim().Split(';');
        int idxCnpj = Array.IndexOf(header, "CNPJ_CIA");
        int idxName = Array.IndexOf(header, "DENOM_SOCIAL");
        int idxSit = Array.IndexOf(header, "SIT");
        int idxCvm = Array.IndexOf(header, "CD_CVM");
        int idxCat = Array.IndexOf(header, "CATEG_REG");
        int idxSector = Array.IndexOf(header, "SETOR_ATIV");
        int idxMarket = Array.IndexOf(header, "TP_MERC");

        // Group active rows by canonical (normalized CD_CVM, CNPJ_CIA) so dual-market entries
        // (e.g. BOLSA + BALCÃO ORGANIZADO for Petrobras CD_CVM 9512) merge into a single issuer record.
        var grouped = new Dictionary<(string CvmKey, string CnpjKey), (CvmCompanySummary Summary, HashSet<string> Markets)>();

        for (var i = 1; i < lines.Length; i++)
        {
            var cols = lines[i].Trim().Split(';');
            if (cols.Length <= Math.Max(idxName, Math.Max(idxSit, idxCvm)))
            {
                continue;
            }

            var status = idxSit >= 0 ? cols[idxSit].Trim() : string.Empty;
            if (!status.Equals("ATIVO", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var cvmCode = idxCvm >= 0 ? NormalizeCvmCode(cols[idxCvm]) : string.Empty;
            var name = idxName >= 0 ? cols[idxName].Trim() : string.Empty;
            var cnpj = idxCnpj >= 0 ? cols[idxCnpj].Trim() : string.Empty;
            if (string.IsNullOrWhiteSpace(cvmCode) || string.IsNullOrWhiteSpace(name))
            {
                continue;
            }

            var sector = idxSector >= 0 && idxSector < cols.Length && !string.IsNullOrWhiteSpace(cols[idxSector])
                ? cols[idxSector].Trim()
                : "N/A";
            var category = idxCat >= 0 && idxCat < cols.Length ? cols[idxCat].Trim() : string.Empty;
            var market = idxMarket >= 0 && idxMarket < cols.Length ? cols[idxMarket].Trim() : string.Empty;

            var key = (cvmCode, cnpj);
            if (!grouped.TryGetValue(key, out var entry))
            {
                var markets = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                if (!string.IsNullOrWhiteSpace(market))
                {
                    markets.Add(market);
                }

                var summary = new CvmCompanySummary(
                    cvmCode,
                    cnpj,
                    name,
                    sector,
                    status,
                    category,
                    $"https://www.rad.cvm.gov.br/ENET/frmConsultaExternaCVM.aspx?codigoCVM={Uri.EscapeDataString(cvmCode)}",
                    AttributionText,
                    market);
                grouped[key] = (summary, markets);
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(market))
                {
                    entry.Markets.Add(market);
                }

                // Prefer BOLSA metadata if current entry has richer sector/category
                if (market.Equals("BOLSA", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(sector) && sector != "N/A")
                {
                    grouped[key] = (entry.Summary with { Sector = sector, RegistrationCategory = string.IsNullOrWhiteSpace(category) ? entry.Summary.RegistrationCategory : category }, entry.Markets);
                }
            }
        }

        return grouped.Values
            .Select(v =>
            {
                var orderedMarkets = v.Markets
                    .OrderByDescending(m => m.Equals("BOLSA", StringComparison.OrdinalIgnoreCase))
                    .ThenBy(m => m, StringComparer.OrdinalIgnoreCase);
                return v.Summary with { TradingMarkets = string.Join(", ", orderedMarkets) };
            })
            .OrderBy(c => c.LegalName, StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }

    private async Task<CvmCompanyFundamentals> FetchCompanyFundamentalsAsync(
        CvmCompanySummary company,
        string normalizedCvmCode,
        CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        var currentYear = DateTime.UtcNow.Year;
        var periods = new List<CvmFinancialPeriod>();

        // Check last 3 annual DFP archives (e.g. 2025, 2024, 2023) + current year ITR (quarterly)
        var dfpYears = new[] { currentYear - 1, currentYear - 2, currentYear - 3 };
        foreach (var year in dfpYears)
        {
            var extracted = await TryExtractFromArchiveAsync(
                $"dados/CIA_ABERTA/DOC/DFP/DADOS/dfp_cia_aberta_{year}.zip",
                "dfp_cia_aberta",
                "DFP",
                year,
                normalizedCvmCode,
                ct);
            periods.AddRange(extracted);
        }

        var itrExtracted = await TryExtractFromArchiveAsync(
            $"dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_{currentYear}.zip",
            "itr_cia_aberta",
            "ITR",
            currentYear,
            normalizedCvmCode,
            ct);
        periods.AddRange(itrExtracted);

        // Deduplicate by (ReferenceDate, DocumentType), keeping highest Version and Consolidated over Individual
        var dedupedPeriods = periods
            .GroupBy(p => (p.ReferenceDate, p.DocumentType))
            .Select(g => g
                .OrderByDescending(x => x.StatementScope == "Consolidado")
                .ThenByDescending(x => x.Version)
                .First())
            .OrderByDescending(p => p.ReferenceDate, StringComparer.Ordinal)
            .Take(8)
            .ToArray();

        sw.Stop();
        _telemetry.RecordProviderCall("cvm-open-data", "ok", sw.Elapsed.TotalMilliseconds);

        return new CvmCompanyFundamentals(
            company.CvmCode,
            company.Cnpj,
            company.LegalName,
            company.Sector,
            company.TradingMarkets,
            company.RegistrationCategory,
            DateTimeOffset.UtcNow,
            "CVM Dados Abertos",
            AttributionText,
            company.SourceUrl,
            "Valores contábeis oficiais extraídos diretamente dos arquivos DFP (anual) e ITR (trimestral) da CVM, normalizados da escala original (ESCALA_MOEDA=MIL -> BRL) com preferência por demonstrações consolidadas e maior versão entregue (ORDEM_EXERC=ÚLTIMO). Passivo Exigível = Passivo Circulante (2.01) + Passivo Não Circulante (2.02). Múltiplos dependentes de cotação de mercado não são calculados sem feed licenciado.",
            dedupedPeriods);
    }

    private async Task<IReadOnlyList<CvmFinancialPeriod>> TryExtractFromArchiveAsync(
        string relativeUrl,
        string filePrefix,
        string docType,
        int year,
        string normalizedCvmCode,
        CancellationToken ct)
    {
        try
        {
            using var response = await _httpClient.GetAsync(relativeUrl, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!response.IsSuccessStatusCode)
            {
                return [];
            }

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var ms = new MemoryStream();
            await stream.CopyToAsync(ms, ct);
            ms.Position = 0;

            return ParseCvmFinancialZip(ms, filePrefix, docType, year, normalizedCvmCode);
        }
        catch
        {
            return [];
        }
    }

    public static IReadOnlyList<CvmFinancialPeriod> ParseCvmFinancialZip(
        Stream zipStream,
        string filePrefix,
        string docType,
        int year,
        string normalizedCvmCode)
    {
        using var zip = new ZipArchive(zipStream, ZipArchiveMode.Read, leaveOpen: true);

        // Try consolidated first; if empty for this issuer, fall back to individual
        var consolidated = ExtractStatementsForScope(zip, filePrefix, docType, year, "con", "Consolidado", normalizedCvmCode);
        if (consolidated.Count > 0)
        {
            return consolidated;
        }

        return ExtractStatementsForScope(zip, filePrefix, docType, year, "ind", "Individual", normalizedCvmCode);
    }

    private static IReadOnlyList<CvmFinancialPeriod> ExtractStatementsForScope(
        ZipArchive zip,
        string filePrefix,
        string docType,
        int year,
        string scopeSuffix,
        string scopeLabel,
        string normalizedCvmCode)
    {
        var dre = ReadStatementLines(zip.GetEntry($"{filePrefix}_DRE_{scopeSuffix}_{year}.csv"), normalizedCvmCode);
        var bpa = ReadStatementLines(zip.GetEntry($"{filePrefix}_BPA_{scopeSuffix}_{year}.csv"), normalizedCvmCode);
        var bpp = ReadStatementLines(zip.GetEntry($"{filePrefix}_BPP_{scopeSuffix}_{year}.csv"), normalizedCvmCode);

        var allDates = dre.Keys.Concat(bpa.Keys).Concat(bpp.Keys).Distinct(StringComparer.Ordinal).ToArray();
        var results = new List<CvmFinancialPeriod>();

        foreach (var refDate in allDates)
        {
            dre.TryGetValue(refDate, out var dreAcc);
            bpa.TryGetValue(refDate, out var bpaAcc);
            bpp.TryGetValue(refDate, out var bppAcc);

            var version = Math.Max(dreAcc?.Version ?? 0, Math.Max(bpaAcc?.Version ?? 0, bppAcc?.Version ?? 0));
            var scale = dreAcc?.Scale ?? bpaAcc?.Scale ?? bppAcc?.Scale ?? "MIL";
            var currency = (dreAcc?.Currency ?? bpaAcc?.Currency ?? bppAcc?.Currency ?? "REAL").Equals("REAL", StringComparison.OrdinalIgnoreCase)
                ? "BRL"
                : "BRL";

            decimal? revenue = dreAcc?.GetAccount("3.01");
            decimal? operatingIncome = dreAcc?.GetAccount("3.05");
            decimal? netIncome = dreAcc?.GetAccount("3.11") ?? dreAcc?.GetAccount("3.09");
            decimal? totalAssets = bpaAcc?.GetAccount("1");
            decimal? currentLiabilities = bppAcc?.GetAccount("2.01");
            decimal? nonCurrentLiabilities = bppAcc?.GetAccount("2.02");
            decimal? totalLiabilities = (currentLiabilities.HasValue || nonCurrentLiabilities.HasValue)
                ? (currentLiabilities ?? 0m) + (nonCurrentLiabilities ?? 0m)
                : null;
            decimal? equity = bppAcc?.GetAccount("2.03");

            if (!revenue.HasValue && !netIncome.HasValue && !totalAssets.HasValue && !equity.HasValue)
            {
                continue;
            }

            decimal? netMargin = revenue is > 0m && netIncome.HasValue
                ? decimal.Round((netIncome.Value / revenue.Value) * 100m, 2, MidpointRounding.ToEven)
                : null;
            decimal? roe = equity is > 0m && netIncome.HasValue
                ? decimal.Round((netIncome.Value / equity.Value) * 100m, 2, MidpointRounding.ToEven)
                : null;
            decimal? debtToAssets = totalAssets is > 0m && totalLiabilities.HasValue
                ? decimal.Round((totalLiabilities.Value / totalAssets.Value) * 100m, 2, MidpointRounding.ToEven)
                : null;

            results.Add(new CvmFinancialPeriod(
                refDate,
                docType,
                scopeLabel,
                version,
                currency,
                scale,
                revenue,
                operatingIncome,
                netIncome,
                totalAssets,
                totalLiabilities,
                equity,
                netMargin,
                roe,
                debtToAssets));
        }

        return results;
    }

    private sealed class StatementBucket
    {
        public int Version { get; set; }
        public string Currency { get; set; } = "REAL";
        public string Scale { get; set; } = "MIL";
        public Dictionary<string, (int Version, decimal Value)> Accounts { get; } = new(StringComparer.Ordinal);

        public decimal? GetAccount(string code) => Accounts.TryGetValue(code, out var entry) ? entry.Value : null;
    }

    private static Dictionary<string, StatementBucket> ReadStatementLines(ZipArchiveEntry? entry, string targetCvmCode)
    {
        var byDate = new Dictionary<string, StatementBucket>(StringComparer.Ordinal);
        if (entry is null)
        {
            return byDate;
        }

        var wantedCodes = new HashSet<string>(StringComparer.Ordinal) { "1", "2.01", "2.02", "2.03", "3.01", "3.05", "3.09", "3.11" };

        using var stream = entry.Open();
        using var reader = new StreamReader(stream, Encoding.Latin1);
        var headerLine = reader.ReadLine();
        if (string.IsNullOrWhiteSpace(headerLine))
        {
            return byDate;
        }

        var header = headerLine.Trim().Split(';');
        int idxCvm = Array.IndexOf(header, "CD_CVM");
        int idxDtRef = Array.IndexOf(header, "DT_REFER");
        int idxVersao = Array.IndexOf(header, "VERSAO");
        int idxMoeda = Array.IndexOf(header, "MOEDA");
        int idxEscala = Array.IndexOf(header, "ESCALA_MOEDA");
        int idxOrdem = Array.IndexOf(header, "ORDEM_EXERC");
        int idxConta = Array.IndexOf(header, "CD_CONTA");
        int idxValor = Array.IndexOf(header, "VL_CONTA");
        int idxDtIni = Array.IndexOf(header, "DT_INI_EXERC");
        int idxDtFim = Array.IndexOf(header, "DT_FIM_EXERC");

        if (idxCvm < 0 || idxDtRef < 0 || idxConta < 0 || idxValor < 0)
        {
            return byDate;
        }

        while (reader.ReadLine() is string line)
        {
            // Fast pre-filter before splitting all columns
            if (!line.Contains(targetCvmCode, StringComparison.Ordinal))
            {
                continue;
            }

            var cols = line.Split(';');
            if (cols.Length <= Math.Max(idxValor, Math.Max(idxConta, idxCvm)))
            {
                continue;
            }

            if (!NormalizeCvmCode(cols[idxCvm]).Equals(targetCvmCode, StringComparison.Ordinal))
            {
                continue;
            }

            var ordem = idxOrdem >= 0 && idxOrdem < cols.Length ? cols[idxOrdem].Trim() : string.Empty;
            if (!ordem.Equals("ÚLTIMO", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var account = cols[idxConta].Trim();
            if (!wantedCodes.Contains(account))
            {
                continue;
            }

            // For ITR DRE, skip 3-month sub-slices when YTD (Jan 1 -> DT_FIM) exists, or prefer full period starting Jan 1 for comparability
            if (idxDtIni >= 0 && idxDtFim >= 0 && idxDtIni < cols.Length && idxDtFim < cols.Length)
            {
                var dtIni = cols[idxDtIni].Trim();
                var dtFim = cols[idxDtFim].Trim();
                if (dtIni.Length == 10 && dtFim.Length == 10 && !dtIni.EndsWith("-01-01", StringComparison.Ordinal))
                {
                    continue;
                }
            }

            if (!decimal.TryParse(cols[idxValor].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var rawVal))
            {
                continue;
            }

            var dtRef = cols[idxDtRef].Trim();
            var version = idxVersao >= 0 && idxVersao < cols.Length && int.TryParse(cols[idxVersao].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var v) ? v : 1;
            var scale = idxEscala >= 0 && idxEscala < cols.Length ? cols[idxEscala].Trim().ToUpperInvariant() : "MIL";
            var currency = idxMoeda >= 0 && idxMoeda < cols.Length ? cols[idxMoeda].Trim() : "REAL";

            var multiplier = scale switch
            {
                "MIL" => 1_000m,
                "MILHAO" or "MILHÃO" or "MILHOES" or "MILHÕES" => 1_000_000m,
                _ => 1m,
            };

            var normalizedValue = decimal.Round(rawVal * multiplier, 2, MidpointRounding.ToEven);

            if (!byDate.TryGetValue(dtRef, out var bucket))
            {
                bucket = new StatementBucket { Version = version, Currency = currency, Scale = scale };
                byDate[dtRef] = bucket;
            }

            if (version >= bucket.Version)
            {
                bucket.Version = version;
                bucket.Scale = scale;
                bucket.Currency = currency;
            }

            if (!bucket.Accounts.TryGetValue(account, out var existing) || version >= existing.Version)
            {
                bucket.Accounts[account] = (version, normalizedValue);
            }
        }

        return byDate;
    }

    public static string NormalizeCvmCode(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return string.Empty;
        }

        var trimmed = raw.Trim().TrimStart('0');
        return string.IsNullOrEmpty(trimmed) ? "0" : trimmed;
    }

    private static bool ContainsAccentInsensitive(string source, string query) =>
        PtCompare.IndexOf(source, query, CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) >= 0;
}
