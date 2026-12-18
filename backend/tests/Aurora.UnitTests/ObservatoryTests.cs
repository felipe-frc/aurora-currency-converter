using System.Net;
using System.Text;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Application.Observatory;
using Aurora.Domain.Assets;
using Aurora.Domain.Common;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;
using Aurora.Infrastructure.Observability;
using Aurora.Infrastructure.Providers;
using Xunit;

namespace Aurora.UnitTests;

public sealed class ObservatoryTests
{
    [Fact]
    public void Catalog_SeparatesRealGeographyEconomiesLicensesAndSharedMonetaryPolicy()
    {
        Assert.Equal(177, ObservatoryCatalog.Geography.GetProperty("features").GetArrayLength());
        Assert.Equal(217, ObservatoryCatalog.Countries.Count(c => c.WorldBank));
        Assert.Equal(21, ObservatoryCatalog.Countries.Count(c => c.EuroArea));
        Assert.Equal(8, ObservatoryCatalog.Indicators.Count(i => i.IsLayer));
        Assert.Equal(16, ObservatoryCatalog.Metadata.GetProperty("indicators").GetArrayLength());
        Assert.All(ObservatoryCatalog.Metadata.GetProperty("indicators").EnumerateArray(), m => Assert.Equal("CC BY-4.0", m.GetProperty("license").GetString()));
        Assert.True(ObservatoryCatalog.RequireCountry("xkx").HasGeometry);
        Assert.False(ObservatoryCatalog.RequireCountry("MNE").EuroArea);
        Assert.Equal("flow", ObservatoryCatalog.Require("gdp").Kind);
        Assert.Equal("stock", ObservatoryCatalog.Require("reserves").Kind);
        Assert.Equal("linear", ObservatoryCatalog.Require("fdiIn").Scale);
        Assert.Throws<DomainException>(() => ObservatoryCatalog.Require("arbitrary"));
        Assert.Throws<DomainException>(() => ObservatoryCatalog.RequireCountry("../../etc"));
    }

    [Fact]
    public async Task WorldBank_GlobalBatchFiltersAggregatesNullsFutureYearsAndPreservesPrecisionStatusAndPagination()
    {
        var requests = new List<string>();
        using var http = Client(request => {
            requests.Add(request.RequestUri!.Query);
            return Json(requests.Count == 1 ? """
              [{"pages":2},[
                {"countryiso3code":"BRA","date":"2024","value":2180000000000.12345678,"obs_status":"E"},
                {"countryiso3code":"WLD","date":"2024","value":999},
                {"countryiso3code":"USA","date":"2024","value":null},
                {"countryiso3code":"USA","date":"2099","value":999}]]
              """ : """[{"pages":2},[{"countryiso3code":"USA","date":"2024","value":30000000000000}]]""");
        });
        using var telemetry = new AuroraMetrics();
        var provider = new WorldBankEconomicIndicatorProvider(http, telemetry);
        var rows = await provider.FetchGlobalObservationsAsync(ObservatoryCatalog.Require("gdp"), new(2010, 1, 1), new(2026, 12, 5), default);
        Assert.Equal(2, rows.Count);
        Assert.Equal(2180000000000.12345678m, rows[0].Value);
        Assert.Equal("E", rows[0].ObservationStatus);
        Assert.Equal("annual", ObservatoryService.Map(rows[0], ObservatoryCatalog.Require("gdp")).Frequency);
        Assert.Equal("2180000000000.12345678", ObservatoryService.Map(rows[0], ObservatoryCatalog.Require("gdp")).Value);
        Assert.Contains("mrnev=12", requests[0]); Assert.Contains("page=2", requests[1]);
    }

    [Theory]
    [InlineData(429, ExternalProviderErrorCode.RateLimited)]
    [InlineData(503, ExternalProviderErrorCode.UpstreamUnavailable)]
    public async Task GlobalWorldBank_ClassifiesProviderFailures(int status, ExternalProviderErrorCode expected)
    {
        using var http = Client(_ => new((HttpStatusCode)status));
        using var telemetry = new AuroraMetrics();
        var ex = await Assert.ThrowsAsync<ExternalProviderException>(() => new WorldBankEconomicIndicatorProvider(http, telemetry)
            .FetchGlobalObservationsAsync(ObservatoryCatalog.Require("growth"), new(2020, 1, 1), new(2026, 12, 5), default));
        Assert.Equal(expected, ex.ErrorCode);
    }

    [Fact]
    public void Bis_UsesEuroAreaOnlyAndDoesNotInventPolicyForUnilateralEuroUsers()
    {
        using var json = JsonDocument.Parse("""
        {"data":{"structures":[{"dimensions":{"series":[{"id":"FREQ","values":[{"id":"D"}]},{"id":"REF_AREA","values":[{"id":"XM"},{"id":"US"},{"id":"DE"}]}],"observation":[{"values":[{"id":"2026-12-01"}]}]}}],"dataSets":[{"series":{"0:0":{"observations":{"0":[2.5]}},"0:1":{"observations":{"0":["3.875"]}},"0:2":{"observations":{"0":[99]}}}}]}}
        """);
        var rows = BisEconomicIndicatorProvider.ParseGlobalPolicyRates(json.RootElement, new(2026, 12, 5));
        Assert.Equal(22, rows.Count);
        Assert.Equal(2.5m, Assert.Single(rows, r => r.CountryCode == "BG").Value);
        Assert.Equal(2.5m, Assert.Single(rows, r => r.CountryCode == "DE").Value);
        Assert.Equal(3.875m, Assert.Single(rows, r => r.CountryCode == "US").Value);
        Assert.DoesNotContain(rows, r => r.CountryCode is "ME" or "XK");
        Assert.Empty(BisEconomicIndicatorProvider.ParseGlobalPolicyRates(json.RootElement, new(2020, 1, 1)));
    }

    [Fact]
    public async Task GlobalFx_RequestsEcbExplicitlyAndPreservesDateOnlyAndRealHistory()
    {
        string? query = null;
        using var http = Client(request => { query = request.RequestUri!.Query; return Json("""[{"date":"2025-01-01","base":"USD","quote":"USD","rate":1},{"date":"2025-01-01","base":"USD","quote":"BRL","rate":5.12345678}]"""); });
        using var telemetry = new AuroraMetrics();
        var rates = await new FrankfurterExchangeRateProvider(http, telemetry).FetchGlobalReferenceRatesAsync(new(2024, 1, 1), default);
        Assert.Contains("providers=ECB", query); Assert.Contains("group=month", query);
        var row = Assert.Single(rates);
        Assert.Equal(5.12345678m, row.Rate); Assert.Equal(0, row.ReferenceTimestamp.Hour);
        Assert.Equal(ObservatoryCatalog.FxProvider, row.Provider);
    }

    [Fact]
    public async Task ObservatoryCountryMarkets_PaginatesBeyondFirst250FxRowsToReturnLatestRateAndFullHistory()
    {
        var start = new DateTimeOffset(2025, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var allRates = Enumerable.Range(0, 260)
            .Select(i => new ExchangeRate(
                new CurrencyPair(new("USD"), new("BRL")),
                5.00m + i * 0.001m,
                start.AddDays(i),
                start.AddDays(i),
                ObservatoryCatalog.FxProvider,
                DataGranularity.Daily))
            .ToArray();

        var service = new ObservatoryService(new PaginatedFxStoreStub(allRates), new PassThroughCache());
        var panel = await service.GetCountryAsync("BRA", "markets", CancellationToken.None);

        var brl = Assert.Single(panel.Fx);
        Assert.Equal("BRL", brl.Currency);
        Assert.Equal(260, brl.History.Count);
        Assert.Equal("5.259", brl.Rate);
        Assert.Equal(DateOnly.FromDateTime(start.AddDays(259).UtcDateTime), brl.ReferenceDate);
    }

    private sealed class PassThroughCache : IFinancialCache
    {
        public Task<T> GetOrCreateAsync<T>(string key, TimeSpan ttl, Func<CancellationToken, Task<T>> factory, CancellationToken cancellationToken) where T : class
            => factory(cancellationToken);
        public Task RemoveAsync(string key, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class PaginatedFxStoreStub(IReadOnlyList<ExchangeRate> rates) : IFinancialDataStore
    {
        public Task<(IReadOnlyList<ExchangeRate> Items, int TotalCount)> GetHistoricalRatesPageAsync(
            CurrencyPair pair, DateOnly fromDate, DateOnly toDate, int page, int pageSize, string? preferredProvider, CancellationToken cancellationToken)
        {
            var pageItems = rates.Skip((page - 1) * pageSize).Take(pageSize).ToArray();
            return Task.FromResult<(IReadOnlyList<ExchangeRate>, int)>((pageItems, rates.Count));
        }

        public Task<IReadOnlyList<EconomicIndicatorObservation>> GetLatestEconomicIndicatorsAsync(CancellationToken cancellationToken)
            => Task.FromResult<IReadOnlyList<EconomicIndicatorObservation>>([]);
        public Task<IReadOnlyList<CurrencyMetadata>> GetActiveCurrenciesAsync(CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<IReadOnlyList<ExchangeRate>> GetLatestRatesForBaseAsync(CurrencyCode baseCurrency, IReadOnlyCollection<CurrencyCode>? quoteCurrencies, CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<ExchangeRate?> GetLatestPairRateAsync(CurrencyPair pair, CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<(DateOnly? MinDate, DateOnly? MaxDate, int Count)> GetHistoricalRateCoverageAsync(CurrencyPair pair, DateOnly fromDate, DateOnly toDate, string? preferredProvider, CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<int> UpsertExchangeRatesAsync(IReadOnlyCollection<ExchangeRate> r, CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<(IReadOnlyList<EconomicIndicatorObservation> Items, int TotalCount)> GetEconomicHistoryPageAsync(string indicatorCode, DateOnly fromDate, DateOnly toDate, int page, int pageSize, CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<(DateOnly? MinDate, DateOnly? MaxDate, int Count)> GetEconomicHistoryCoverageAsync(string indicatorCode, DateOnly fromDate, DateOnly toDate, CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<int> UpsertEconomicObservationsAsync(IReadOnlyCollection<EconomicIndicatorObservation> observations, CancellationToken cancellationToken) => throw new NotImplementedException();
        public Task<bool> TryExecuteWithIngestionLeaseAsync(string jobKey, string providerSlug, Func<CancellationToken, Task<int>> ingestionWork, CancellationToken cancellationToken) => throw new NotImplementedException();
    }
    private static HttpClient Client(Func<HttpRequestMessage, HttpResponseMessage> respond) => new(new Handler(respond)) { BaseAddress = new Uri("https://example.invalid/") };
    private static HttpResponseMessage Json(string body) => new(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    private sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) { ct.ThrowIfCancellationRequested(); return Task.FromResult(respond(request)); }
    }
}
