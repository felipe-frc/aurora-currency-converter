using System.Diagnostics;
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
    string Attribution);

public sealed class CvmFundamentalsProvider
{
    private const string AttributionText = "Fonte: CVM — Portal de Dados Abertos (Cadastro de Companhias Abertas)";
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
            "cvm:cia-aberta:catalog",
            TimeSpan.FromHours(24),
            FetchCatalogAsync,
            cancellationToken);

        var q = (query ?? string.Empty).Trim();
        var clamped = Math.Clamp(limit, 1, 50);

        IEnumerable<CvmCompanySummary> filtered = catalog;
        if (!string.IsNullOrEmpty(q))
        {
            filtered = catalog.Where(c =>
                c.LegalName.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                c.Cnpj.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                c.Sector.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                c.CvmCode.Equals(q, StringComparison.OrdinalIgnoreCase));
        }

        return filtered.Take(clamped).ToArray();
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
        var lines = text.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        if (lines.Length < 2)
        {
            sw.Stop();
            _telemetry.RecordProviderCall("cvm-open-data", "empty", sw.Elapsed.TotalMilliseconds);
            return [];
        }

        var header = lines[0].Trim().Split(';');
        int idxCnpj = Array.IndexOf(header, "CNPJ_CIA");
        int idxName = Array.IndexOf(header, "DENOM_SOCIAL");
        int idxSit = Array.IndexOf(header, "SIT");
        int idxCvm = Array.IndexOf(header, "CD_CVM");
        int idxCat = Array.IndexOf(header, "CATEG_REG");
        int idxSector = Array.IndexOf(header, "SETOR_ATIV");

        var list = new List<CvmCompanySummary>();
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

            var cvmCode = idxCvm >= 0 ? cols[idxCvm].Trim() : string.Empty;
            var name = idxName >= 0 ? cols[idxName].Trim() : string.Empty;
            if (string.IsNullOrWhiteSpace(cvmCode) || string.IsNullOrWhiteSpace(name))
            {
                continue;
            }

            list.Add(new CvmCompanySummary(
                cvmCode,
                idxCnpj >= 0 ? cols[idxCnpj].Trim() : string.Empty,
                name,
                idxSector >= 0 && idxSector < cols.Length ? cols[idxSector].Trim() : "N/A",
                status,
                idxCat >= 0 && idxCat < cols.Length ? cols[idxCat].Trim() : string.Empty,
                $"https://www.rad.cvm.gov.br/ENET/frmConsultaExternaCVM.aspx?codigoCVM={Uri.EscapeDataString(cvmCode)}",
                AttributionText));
        }

        sw.Stop();
        _telemetry.RecordProviderCall("cvm-open-data", "ok", sw.Elapsed.TotalMilliseconds);
        return list.OrderBy(c => c.LegalName, StringComparer.OrdinalIgnoreCase).ToArray();
    }
}
