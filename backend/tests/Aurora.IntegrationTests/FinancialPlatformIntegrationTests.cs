using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Aurora.Application.Abstractions;
using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;
using Aurora.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Testcontainers.PostgreSql;
using Testcontainers.Redis;
using Xunit;

namespace Aurora.IntegrationTests;

public sealed class AuroraPlatformFixture : IAsyncLifetime
{
    public PostgreSqlContainer Postgres { get; } = new PostgreSqlBuilder("postgres:17-alpine")
        .WithDatabase("aurora_fx_test")
        .WithUsername("aurora_test")
        .WithPassword("aurora_test_local_only")
        .Build();

    public RedisContainer Redis { get; } = new RedisBuilder("redis:7.4-alpine").Build();

    public FakeExchangeRateProvider FakeFxProvider { get; } = new();
    public FakeEconomicIndicatorProvider FakeEconProvider { get; } = new();

    public WebApplicationFactory<Program> Factory { get; private set; } = default!;

    public async Task InitializeAsync()
    {
        await Task.WhenAll(Postgres.StartAsync(), Redis.StartAsync());

        Factory = new WebApplicationFactory<Program>()
            .WithWebHostBuilder(builder =>
            {
                builder.UseEnvironment("Development");
                builder.UseSetting("ConnectionStrings:AuroraDb", Postgres.GetConnectionString());
                builder.UseSetting("ConnectionStrings:Redis", Redis.GetConnectionString());
                builder.UseSetting("Ingestion:Enabled", "false");
                builder.UseSetting("RateLimiting:PermitLimit", "100");
                builder.UseSetting("RateLimiting:WindowSeconds", "60");

                builder.ConfigureServices(services =>
                {
                    services.RemoveAll<IExchangeRateProvider>();
                    services.RemoveAll<IEconomicIndicatorProvider>();
                    services.AddSingleton<IExchangeRateProvider>(FakeFxProvider);
                    services.AddSingleton<IEconomicIndicatorProvider>(FakeEconProvider);
                });
            });

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AuroraDbContext>();
        await db.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        if (Factory is not null)
        {
            await Factory.DisposeAsync();
        }

        await Task.WhenAll(Postgres.DisposeAsync().AsTask(), Redis.DisposeAsync().AsTask());
    }
}

public sealed class FakeExchangeRateProvider : IExchangeRateProvider
{
    public int LatestCalls { get; private set; }
    public string ProviderSlug => "frankfurter-ecb";
    public string DisplayName => "ECB/Frankfurter";
    public int Priority => 10;

    public bool SupportsPair(CurrencyPair pair) => !pair.IsIdentity;

    public Task<IReadOnlyList<ExchangeRate>> FetchLatestRatesAsync(
        CurrencyCode baseCurrency,
        IReadOnlyCollection<CurrencyCode> targetCurrencies,
        CancellationToken cancellationToken)
    {
        LatestCalls++;
        var refTime = new DateTimeOffset(2026, 12, 1, 15, 0, 0, TimeSpan.Zero);
        var ingested = DateTimeOffset.UtcNow;

        var results = targetCurrencies.Select(target =>
        {
            var rate = (baseCurrency.Value, target.Value) switch
            {
                ("USD", "BRL") => 5.5626m,
                ("BRL", "USD") => 0.179772m,
                ("USD", "JPY") => 159.79m,
                ("EUR", "USD") => 1.0908m,
                ("EUR", "BRL") => 6.0677m,
                _ => 1.25m,
            };

            return new ExchangeRate(new CurrencyPair(baseCurrency, target), rate, refTime, ingested, DisplayName);
        }).ToArray();

        return Task.FromResult<IReadOnlyList<ExchangeRate>>(results);
    }

    public Task<IReadOnlyList<ExchangeRate>> FetchHistoricalRatesAsync(
        CurrencyPair pair,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var ingested = DateTimeOffset.UtcNow;
        var list = new List<ExchangeRate>
        {
            new(pair, 5.5000m, new DateTimeOffset(fromDate.ToDateTime(new TimeOnly(15, 0)), TimeSpan.Zero), ingested, DisplayName),
            new(pair, 5.5626m, new DateTimeOffset(toDate.ToDateTime(new TimeOnly(15, 0)), TimeSpan.Zero), ingested, DisplayName),
        };
        return Task.FromResult<IReadOnlyList<ExchangeRate>>(list);
    }
}

public sealed class FakeEconomicIndicatorProvider : IEconomicIndicatorProvider
{
    public string ProviderSlug => "bcb-sgs";

    public IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries { get; } =
    [
        new("BR_SELIC_TARGET", "432", "BR", "Taxa Selic Meta", "Selic Target Rate", "% a.a.", DataGranularity.Daily, "America/Sao_Paulo", "BCB/SGS", "Fonte: Banco Central do Brasil — SGS (Dados Abertos / ODbL)"),
    ];

    public Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken)
    {
        var d = SupportedSeries.First();
        IReadOnlyList<EconomicIndicatorObservation> list =
        [
            new(d.IndicatorCode, d.SourceSeriesCode, d.CountryCode, d.NamePtBr, d.NameEnUs, d.Unit, d.Frequency, d.TimeZoneId, 13.25m, fromDate, DateTimeOffset.UtcNow, d.Provider, d.Attribution),
            new(d.IndicatorCode, d.SourceSeriesCode, d.CountryCode, d.NamePtBr, d.NameEnUs, d.Unit, d.Frequency, d.TimeZoneId, 13.75m, toDate, DateTimeOffset.UtcNow, d.Provider, d.Attribution),
        ];
        return Task.FromResult(list);
    }
}

public sealed class FinancialPlatformIntegrationTests(AuroraPlatformFixture fixture) : IClassFixture<AuroraPlatformFixture>
{
    [Fact]
    public async Task HealthEndpoints_ReportHealthyDatabaseAndConnectedRedis()
    {
        using var client = fixture.Factory.CreateClient();

        var live = await client.GetAsync("/health/live");
        Assert.Equal(HttpStatusCode.OK, live.StatusCode);

        var ready = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);

        using var doc = JsonDocument.Parse(await ready.Content.ReadAsStringAsync());
        Assert.Equal("Ready", doc.RootElement.GetProperty("database").GetString());
        Assert.Equal("Connected", doc.RootElement.GetProperty("cache").GetString());
        Assert.True(ready.Headers.Contains("X-Correlation-ID"));
        Assert.Equal("nosniff", ready.Headers.GetValues("X-Content-Type-Options").Single());
    }

    [Fact]
    public async Task CurrenciesAndConversionEndpoints_ExecuteAuthoritativeDecimalMathAndCacheInRedis()
    {
        using var client = fixture.Factory.CreateClient();

        var currenciesResp = await client.GetAsync("/api/v1/currencies");
        Assert.Equal(HttpStatusCode.OK, currenciesResp.StatusCode);
        var currenciesBody = await currenciesResp.Content.ReadAsStringAsync();
        Assert.Contains("\"JPY\"", currenciesBody);
        Assert.Contains("\"minorUnits\":0", currenciesBody);

        var callsBefore = fixture.FakeFxProvider.LatestCalls;
        var latest1 = await client.GetAsync("/api/v1/rates/latest?base=USD&symbols=BRL,JPY");
        var latest2 = await client.GetAsync("/api/v1/rates/latest?base=USD&symbols=BRL,JPY");
        Assert.Equal(HttpStatusCode.OK, latest1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, latest2.StatusCode);
        // Second identical request served from Redis cache without calling provider again
        Assert.Equal(callsBefore + 1, fixture.FakeFxProvider.LatestCalls);

        var convertResp = await client.PostAsJsonAsync("/api/v1/convert", new { from = "USD", to = "JPY", amount = "10.50" });
        Assert.Equal(HttpStatusCode.OK, convertResp.StatusCode);
        using var convDoc = JsonDocument.Parse(await convertResp.Content.ReadAsStringAsync());
        Assert.Equal("1678", convDoc.RootElement.GetProperty("convertedAmount").GetString());
        Assert.Equal(0, convDoc.RootElement.GetProperty("minorUnits").GetInt32());
        Assert.Equal("ECB/Frankfurter", convDoc.RootElement.GetProperty("provider").GetString());

        var batchResp = await client.PostAsJsonAsync("/api/v1/convert/batch", new
        {
            items = new[]
            {
                new { from = "USD", to = "BRL", amount = "100.00" },
                new { from = "BRL", to = "BRL", amount = "50.00" },
            },
        });
        Assert.Equal(HttpStatusCode.OK, batchResp.StatusCode);
    }

    [Fact]
    public async Task HistoricalFxAndEconomicsEndpoints_PersistAndPaginateFromPostgres()
    {
        using var client = fixture.Factory.CreateClient();

        var fxHistory = await client.GetAsync("/api/v1/rates/history?base=USD&quote=BRL&from=2026-11-25&to=2026-12-01&page=1&pageSize=10");
        Assert.Equal(HttpStatusCode.OK, fxHistory.StatusCode);
        using var fxDoc = JsonDocument.Parse(await fxHistory.Content.ReadAsStringAsync());
        Assert.Equal(2, fxDoc.RootElement.GetProperty("totalItems").GetInt32());

        var econLatest = await client.GetAsync("/api/v1/economics/indicators");
        Assert.Equal(HttpStatusCode.OK, econLatest.StatusCode);
        var econBody = await econLatest.Content.ReadAsStringAsync();
        Assert.Contains("BR_SELIC_TARGET", econBody);
        Assert.Contains("Banco Central do Brasil", econBody);

        var econHistory = await client.GetAsync("/api/v1/economics/history?code=BR_SELIC_TARGET&from=2026-11-01&to=2026-12-01&page=1&pageSize=10");
        Assert.Equal(HttpStatusCode.OK, econHistory.StatusCode);
    }

    [Fact]
    public async Task InvalidRequest_ReturnsRfc9457ProblemDetailsWithoutStackTrace()
    {
        using var client = fixture.Factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/convert", new { from = "USD", to = "BRL", amount = "-10" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("invalid_amount", body);
        Assert.DoesNotContain("StackTrace", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task PostgresStore_UpsertIsIdempotentAndAdvisoryLockRecordsIngestionRun()
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<IFinancialDataStore>();
        var db = scope.ServiceProvider.GetRequiredService<AuroraDbContext>();

        var sample = new ExchangeRate(
            new CurrencyPair(new("EUR"), new("GBP")),
            0.8450m,
            new DateTimeOffset(2026, 12, 1, 15, 0, 0, TimeSpan.Zero),
            DateTimeOffset.UtcNow,
            "ECB/Frankfurter");

        await store.UpsertExchangeRatesAsync([sample], CancellationToken.None);
        await store.UpsertExchangeRatesAsync([sample], CancellationToken.None);

        var count = await db.ExchangeRates.CountAsync(r => r.BaseCurrency == "EUR" && r.QuoteCurrency == "GBP");
        Assert.Equal(1, count);

        var executed = await store.TryExecuteWithIngestionLeaseAsync(
            "test-job:fx",
            "frankfurter-ecb",
            _ => Task.FromResult(1),
            CancellationToken.None);

        Assert.True(executed);
        Assert.True(await db.IngestionRuns.AnyAsync(r => r.JobKey == "test-job:fx" && r.Status == "Succeeded"));
    }
}
