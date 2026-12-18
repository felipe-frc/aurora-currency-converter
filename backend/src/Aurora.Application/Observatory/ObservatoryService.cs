using System.Globalization;
using Aurora.Application.Abstractions;
using Aurora.Domain.Common;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;

namespace Aurora.Application.Observatory;

public sealed record ObservatoryValue(string Value, string Unit, string Period, DateOnly ReferenceDate,
    DateTimeOffset SyncedAtUtc, string Frequency, string Provider, string SourceSeries, string SourceUrl,
    string License, string Methodology, string Kind, string? SourceStatus, bool IsStale, bool IsLagged);
public sealed record ObservatorySnapshot(ObservatoryIndicator Indicator, IReadOnlyList<ObservatoryIndicator> Layers,
    IReadOnlyList<ObservatoryCountry> Countries, IReadOnlyDictionary<string, ObservatoryValue> Values,
    int Coverage, int EligibleEconomies, string? MinValue, string? MaxValue, string? EarliestPeriod, string? LatestPeriod);
public sealed record ObservatoryFx(string Currency, string Rate, DateOnly ReferenceDate, DateTimeOffset SyncedAtUtc,
    string Provider, string Unit, string Frequency, bool IsStale, IReadOnlyList<ObservatoryFxPoint> History);
public sealed record ObservatoryFxPoint(DateOnly Date, string Value);
public sealed record ObservatoryCountryPanel(ObservatoryCountry Country, string Tab,
    IReadOnlyDictionary<string, ObservatoryValue?> Indicators, IReadOnlyList<ObservatoryValue> GdpHistory,
    IReadOnlyList<FinancialCentre> Centres, IReadOnlyList<ObservatoryFx> Fx, string BilateralStatus, IReadOnlyList<ObservatoryIndicator> Definitions);

public sealed class ObservatoryService(IFinancialDataStore store, IFinancialCache cache)
{
    public async Task<ObservatorySnapshot> GetSnapshotAsync(string indicatorId, CancellationToken ct)
    {
        var definition = ObservatoryCatalog.Require(indicatorId);
        // Population uses the same cached snapshot for the regional distribution,
        // without becoming an additional selectable globe layer.
        if (!definition.IsLayer && definition.Id != "population") throw new DomainException("invalid_observatory_layer", "Indicator is not an enabled globe layer.");
        // Reads only. Financial providers are exclusively called by the coordinated background ingestion.
        return await cache.GetOrCreateAsync(SnapshotKey(definition.Id), TimeSpan.FromMinutes(1), async token =>
        {
            var rows = await store.GetLatestEconomicIndicatorsAsync(definition.Prefix, null, token);
            var countries = ObservatoryCatalog.Countries.ToDictionary(c => definition.Code(c.Iso3), c => c.Iso3);
            var eligibleRows = rows.Where(r => countries.ContainsKey(r.IndicatorCode)).ToArray();
            var values = eligibleRows.ToDictionary(r => countries[r.IndicatorCode], r => Map(r, definition));
            return new ObservatorySnapshot(definition, ObservatoryCatalog.Indicators.Where(i => i.IsLayer).ToArray(),
                ObservatoryCatalog.Countries, values, values.Count, ObservatoryCatalog.Countries.Count(c => c.WorldBank),
                eligibleRows.Length > 0 ? Decimal(eligibleRows.Min(r => r.Value)) : null, eligibleRows.Length > 0 ? Decimal(eligibleRows.Max(r => r.Value)) : null,
                values.Count > 0 ? values.Values.Min(v => v.Period) : null, values.Count > 0 ? values.Values.Max(v => v.Period) : null);
        }, ct);
    }
    public async Task<ObservatoryCountryPanel> GetCountryAsync(string iso3, string tab, CancellationToken ct)
    {
        var country = ObservatoryCatalog.RequireCountry(iso3);
        if (tab is not ("overview" or "markets" or "flows")) throw new DomainException("invalid_observatory_tab", "Unsupported country tab.");
        return await cache.GetOrCreateAsync(CountryKey(country.Iso3, tab), TimeSpan.FromMinutes(15), async token =>
        {
            var rows = country.Iso2.Length == 2 ? await store.GetLatestEconomicIndicatorsAsync("OBS_", country.Iso2, token) : [];
            var definitions = ObservatoryCatalog.Indicators.Where(d => d.Tab == tab).ToArray();
            var indicators = definitions.ToDictionary(d => d.Id, d => rows.FirstOrDefault(r => r.IndicatorCode == d.Code(country.Iso3)) is { } row ? Map(row, d) : null);
            var history = new List<ObservatoryValue>();
            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            if (tab == "overview")
            {
                var gdp = ObservatoryCatalog.Require("gdp");
                var (items, _) = await store.GetEconomicHistoryPageAsync(gdp.Code(country.Iso3), today.AddYears(-60), today, 1, 100, token);
                history.AddRange(items.Select(r => Map(r, gdp)));
            }
            var fx = new List<ObservatoryFx>();
            if (tab == "markets")
            {
                foreach (var currency in country.Currencies.Where(c => c != "USD"))
                {
                    var pair = new CurrencyPair(new("USD"), new(currency));
                    const int pageSize = 250;
                    const int maxPages = 10;
                    var allItems = new List<ExchangeRate>();
                    for (var page = 1; page <= maxPages; page++)
                    {
                        var (pageItems, totalCount) = await store.GetHistoricalRatesPageAsync(pair, today.AddYears(-3), today, page, pageSize, ObservatoryCatalog.FxProvider, token);
                        if (pageItems.Count == 0) break;
                        allItems.AddRange(pageItems);
                        if (allItems.Count >= totalCount || pageItems.Count < pageSize) break;
                    }
                    // The shared store deliberately falls back when a preferred provider is absent.
                    // This view promises ECB-only reference data, so a different provenance is unavailable here.
                    var items = allItems.Where(r => r.Provider == ObservatoryCatalog.FxProvider).ToArray();
                    if (items.Length == 0) continue;
                    var latest = items.MaxBy(r => r.ReferenceTimestamp)!;
                    fx.Add(new(currency, Decimal(latest.Rate), DateOnly.FromDateTime(latest.ReferenceTimestamp.UtcDateTime), latest.IngestedAtUtc,
                        latest.Provider, $"{currency}/USD", "daily reference / monthly history", DateTimeOffset.UtcNow - latest.IngestedAtUtc > TimeSpan.FromHours(36),
                        items.Select(r => new ObservatoryFxPoint(DateOnly.FromDateTime(r.ReferenceTimestamp.UtcDateTime), Decimal(r.Rate))).ToArray()));
                }
            }
            return new ObservatoryCountryPanel(country, tab, indicators, history,
                tab == "markets" ? ObservatoryCatalog.Centres.Where(c => c.Iso3 == country.Iso3).ToArray() : [], fx,
                "No licensed bilateral dataset configured. Country aggregates do not imply bilateral connections.", definitions);
        }, ct);
    }
    public static string CountryKey(string iso3, string tab) => $"aurora:v1:observatory:country:{iso3}:{tab}";
    public static string SnapshotKey(string id) => $"aurora:v1:observatory:snapshot:{id}";
    public static string Decimal(decimal value) => value.ToString("0.############################", CultureInfo.InvariantCulture);
    public static ObservatoryValue Map(EconomicIndicatorObservation row, ObservatoryIndicator definition)
    {
        var annual = row.Frequency == Domain.Assets.DataGranularity.Annual;
        return new(Decimal(row.Value), row.Unit, annual ? row.ReferenceDate.Year.ToString(CultureInfo.InvariantCulture) : row.ReferenceDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            row.ReferenceDate, row.IngestedAtUtc, annual ? "annual" : "daily", row.Provider, row.SourceSeriesCode, definition.SourceUrl,
            definition.License, definition.Methodology, definition.Kind, row.ObservationStatus,
            DateTimeOffset.UtcNow - row.IngestedAtUtc > TimeSpan.FromHours(36),
            annual ? row.ReferenceDate.Year < DateTime.UtcNow.Year - 3 : row.ReferenceDate < DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-45));
    }
}
