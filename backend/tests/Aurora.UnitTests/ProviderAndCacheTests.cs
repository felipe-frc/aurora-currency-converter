using System.Net;
using System.Text;
using Aurora.Application.Abstractions;
using Aurora.Domain.ValueObjects;
using Aurora.Infrastructure.Caching;
using Aurora.Infrastructure.Observability;
using Aurora.Infrastructure.Providers;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Aurora.UnitTests;

public sealed class ProviderAndCacheTests
{
    [Fact]
    public async Task FrankfurterProvider_ParsesValidV2ArrayAndClassifiesHttp429()
    {
        const string json = """[{"date":"2026-12-01","base":"USD","quote":"BRL","rate":5.5626}]""";
        using var okClient = new HttpClient(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json"),
        }))
        {
            BaseAddress = new Uri("https://api.frankfurter.dev/v2/"),
        };

        using var metrics = new AuroraMetrics();
        var provider = new FrankfurterExchangeRateProvider(okClient, metrics);

        var rates = await provider.FetchLatestRatesAsync(new("USD"), [new("BRL")], CancellationToken.None);
        var rate = Assert.Single(rates);
        Assert.Equal(5.5626m, rate.Rate);
        Assert.Equal("ECB/Frankfurter", rate.Provider);
        Assert.Equal(new DateOnly(2026, 12, 1), DateOnly.FromDateTime(rate.ReferenceTimestamp.UtcDateTime));

        using var throttledClient = new HttpClient(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.TooManyRequests)))
        {
            BaseAddress = new Uri("https://api.frankfurter.dev/v2/"),
        };
        var throttledProvider = new FrankfurterExchangeRateProvider(throttledClient, metrics);
        var ex = await Assert.ThrowsAsync<ExternalProviderException>(() =>
            throttledProvider.FetchLatestRatesAsync(new("USD"), [new("BRL")], CancellationToken.None));
        Assert.Equal(ExternalProviderErrorCode.RateLimited, ex.ErrorCode);
    }

    [Fact]
    public async Task BcbPtaxProvider_PrefersFechamentoBulletinAndSupportsInverseBrlBase()
    {
        const string json = """
        {
          "value": [
            {"cotacaoCompra": 5.50, "cotacaoVenda": 5.51, "dataHoraCotacao": "2026-12-01 10:04:13.000", "tipoBoletim": "Abertura"},
            {"cotacaoCompra": 5.55, "cotacaoVenda": 5.56, "dataHoraCotacao": "2026-12-01 13:05:00.000", "tipoBoletim": "Fechamento"}
          ]
        }
        """;

        using var client = new HttpClient(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json"),
        }))
        {
            BaseAddress = new Uri("https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/"),
        };

        using var metrics = new AuroraMetrics();
        var provider = new BcbPtaxExchangeRateProvider(client, metrics);

        var usdToBrl = await provider.FetchHistoricalRatesAsync(new CurrencyPair(new("USD"), new("BRL")), new(2026, 12, 1), new(2026, 12, 1), CancellationToken.None);
        var closing = Assert.Single(usdToBrl);
        Assert.Equal(5.56m, closing.Rate);
        Assert.Equal(16, closing.ReferenceTimestamp.UtcDateTime.Hour); // 13:05 -03:00 => 16:05 UTC
    }

    [Fact]
    public async Task BcbSgsProvider_ParsesObservationsAndIncludesOdblAttribution()
    {
        const string json = """[{"data":"01/12/2026","valor":"13.75"}]""";
        using var client = new HttpClient(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json"),
        }))
        {
            BaseAddress = new Uri("https://api.bcb.gov.br/"),
        };

        using var metrics = new AuroraMetrics();
        var provider = new BcbSgsEconomicIndicatorProvider(client, metrics);

        var obs = await provider.FetchObservationsAsync("BR_SELIC_TARGET", new(2026, 11, 1), new(2026, 12, 1), CancellationToken.None);
        var point = Assert.Single(obs);
        Assert.Equal(13.75m, point.Value);
        Assert.Equal(new DateOnly(2026, 12, 1), point.ReferenceDate);
        Assert.Contains("Banco Central do Brasil", point.Attribution);
    }

    [Fact]
    public async Task RedisFinancialCache_DegradesGracefullyWhenRedisIsUnavailable()
    {
        using var metrics = new AuroraMetrics();
        var cache = new RedisFinancialCache(metrics, NullLogger<RedisFinancialCache>.Instance, redis: null);
        var calls = 0;

        var result = await cache.GetOrCreateAsync(
            "aurora:v1:fx:latest:USD",
            TimeSpan.FromMinutes(5),
            _ =>
            {
                Interlocked.Increment(ref calls);
                return Task.FromResult("fallback-ok");
            },
            CancellationToken.None);

        Assert.Equal("fallback-ok", result);
        Assert.Equal(1, calls);
    }

    [Theory]
    [InlineData("markets:crypto:history:BTC\r\nFORGED", "markets")]
    [InlineData("aurora:v1:fx:latest:USD\r\nFORGED", "aurora:v1:fx:latest")]
    [InlineData("aurora:v1:econ:history:BR_IPCA_MONTHLY:2026", "aurora:v1:econ:history")]
    [InlineData("unknown:\r\nFORGED:namespace:key", "aurora:v1:default")]
    public async Task CacheTelemetry_NeverIncludesRequestKeyFragments(string key, string expectedNamespace)
    {
        var telemetry = new CapturingTelemetry();
        var cache = new RedisFinancialCache(telemetry, NullLogger<RedisFinancialCache>.Instance);
        var result = await cache.GetOrCreateAsync(key, TimeSpan.FromMinutes(1),
            _ => Task.FromResult("data"), CancellationToken.None);
        Assert.Equal("data", result);
        Assert.Equal(expectedNamespace, Assert.Single(telemetry.Namespaces));
        Assert.DoesNotContain("FORGED", telemetry.Namespaces[0]);
        Assert.DoesNotContain('\r', telemetry.Namespaces[0]);
        Assert.DoesNotContain('\n', telemetry.Namespaces[0]);
    }

    private sealed class CapturingTelemetry : IFinancialTelemetry
    {
        public List<string> Namespaces { get; } = [];
        public void RecordCacheHit(string keyNamespace) => Namespaces.Add(keyNamespace);
        public void RecordCacheMiss(string keyNamespace) => Namespaces.Add(keyNamespace);
        public void RecordCacheError(string keyNamespace) => Namespaces.Add(keyNamespace);
        public void RecordProviderCall(string provider, string status, double durationMs) { }
        public void RecordIngestionRun(string jobKey, string status, int recordsUpserted, double durationMs) { }
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(responder(request));
    }
}
