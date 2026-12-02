using System.Net;
using System.Threading.RateLimiting;
using Aurora.Application.Abstractions;
using Aurora.Application.Calculators;
using Aurora.Application.Calendar;
using Aurora.Application.Commodities;
using Aurora.Application.DataIngestion;
using Aurora.Application.EconomicIndicators;
using Aurora.Application.ExchangeRates;
using Aurora.Application.Markets;
using Aurora.Infrastructure.Caching;
using Aurora.Infrastructure.Configuration;
using Aurora.Infrastructure.DataIngestion;
using Aurora.Infrastructure.Observability;
using Aurora.Infrastructure.Persistence;
using Aurora.Infrastructure.Providers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Http.Resilience;
using Microsoft.Extensions.Options;
using Polly;
using StackExchange.Redis;

namespace Aurora.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddAuroraInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services
            .AddOptions<ProviderOptions>()
            .Bind(configuration.GetSection(ProviderOptions.SectionName))
            .ValidateDataAnnotations()
            .ValidateOnStart();

        services
            .AddOptions<IngestionOptions>()
            .Bind(configuration.GetSection(IngestionOptions.SectionName))
            .ValidateDataAnnotations()
            .ValidateOnStart();

        var postgresConnection = configuration.GetConnectionString("AuroraDb");
        if (string.IsNullOrWhiteSpace(postgresConnection))
        {
            throw new InvalidOperationException(
                "ConnectionStrings:AuroraDb must be configured via environment variables or User Secrets.");
        }

        services.AddDbContext<AuroraDbContext>(options =>
            options.UseNpgsql(postgresConnection, npgsql =>
                npgsql.MigrationsAssembly(typeof(AuroraDbContext).Assembly.FullName)));

        var redisConnection = configuration.GetConnectionString("Redis");
        if (!string.IsNullOrWhiteSpace(redisConnection))
        {
            services.AddSingleton<IConnectionMultiplexer>(_ =>
            {
                var redisOptions = ConfigurationOptions.Parse(redisConnection);
                redisOptions.AbortOnConnectFail = false;
                redisOptions.ConnectTimeout = 3000;
                redisOptions.SyncTimeout = 2000;
                return ConnectionMultiplexer.Connect(redisOptions);
            });
        }

        services.AddSingleton<AuroraMetrics>();
        services.AddSingleton<IFinancialTelemetry>(sp => sp.GetRequiredService<AuroraMetrics>());
        services.AddSingleton<IFinancialCache, RedisFinancialCache>();
        services.AddScoped<IFinancialDataStore, EfFinancialDataStore>();
        services.AddScoped<IPlatformDataStore, EfPlatformDataStore>();

        ConfigureResilientHttpClient<IExchangeRateProvider, FrankfurterExchangeRateProvider>(
            services,
            "frankfurter",
            opts => EnsureTrailingSlash(opts.FrankfurterBaseUrl));

        ConfigureResilientHttpClient<IExchangeRateProvider, BcbPtaxExchangeRateProvider>(
            services,
            "bcb-ptax",
            opts => EnsureTrailingSlash(opts.BcbPtaxBaseUrl));

        ConfigureResilientHttpClient<IEconomicIndicatorProvider, BcbSgsEconomicIndicatorProvider>(
            services,
            "bcb-sgs",
            opts => EnsureTrailingSlash(opts.BcbSgsBaseUrl));

        ConfigureResilientHttpClient<IEconomicIndicatorProvider, WorldBankEconomicIndicatorProvider>(
            services,
            "world-bank",
            opts => EnsureTrailingSlash(opts.WorldBankBaseUrl));

        ConfigureResilientHttpClient<ICommodityProvider, BcbIcBrCommodityProvider>(
            services,
            "bcb-icbr",
            opts => EnsureTrailingSlash(opts.BcbSgsBaseUrl));

        ConfigureResilientHttpClient<IEconomicCalendarProvider, IbgeCalendarProvider>(
            services,
            "ibge-calendar",
            opts => EnsureTrailingSlash(opts.IbgeCalendarBaseUrl));

        ConfigureResilientHttpClient<IMarketAssetProvider, CoinGeckoCryptoProvider>(
            services,
            "coingecko",
            opts => EnsureTrailingSlash(opts.CoinGecko.BaseUrl ?? "https://api.coingecko.com/api/v3"));

        services.AddScoped<ICommodityProvider, EiaCommodityProvider>();
        services.AddScoped<IMarketAssetProvider, BrapiEquityProvider>();
        services.AddScoped<IMarketAssetProvider, AlphaVantageEquityProvider>();
        services.AddScoped<IMarketAssetProvider, MarketIndicesGatedProvider>();
        services.AddScoped<IProviderGovernanceRegistry, ProviderGovernanceRegistry>();

        services.AddScoped<ExchangeRateService>();
        services.AddScoped<EconomicIndicatorService>();
        services.AddScoped<CommodityService>();
        services.AddScoped<EconomicCalendarService>();
        services.AddScoped<MarketDataService>();
        services.AddScoped<FinancialCalculatorService>();
        services.AddScoped<FinancialIngestionCoordinator>();
        services.AddHostedService<ScheduledIngestionHostedService>();

        return services;
    }

    private static void ConfigureResilientHttpClient<TInterface, TImplementation>(
        IServiceCollection services,
        string clientName,
        Func<ProviderOptions, string> baseUrlSelector)
        where TInterface : class
        where TImplementation : class, TInterface
    {
        var builder = services.AddHttpClient<TImplementation>(clientName, (sp, client) =>
        {
            var opts = sp.GetRequiredService<IOptions<ProviderOptions>>().Value;
            client.BaseAddress = new Uri(baseUrlSelector(opts), UriKind.Absolute);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("AuroraFX/3.0 (+https://github.com/felipe-frc/aurora-currency-converter)");
            client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
        });

        builder.AddResilienceHandler($"{clientName}-resilience", (pipeline, context) =>
        {
            var opts = context.ServiceProvider.GetRequiredService<IOptions<ProviderOptions>>().Value;

            pipeline.AddConcurrencyLimiter(new ConcurrencyLimiterOptions
            {
                PermitLimit = opts.MaxConcurrentRequestsPerProvider,
                QueueLimit = 16,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            });

            pipeline.AddTimeout(TimeSpan.FromSeconds(opts.TotalTimeoutSeconds));

            pipeline.AddRetry(new HttpRetryStrategyOptions
            {
                MaxRetryAttempts = 2,
                BackoffType = DelayBackoffType.Exponential,
                UseJitter = true,
                Delay = TimeSpan.FromMilliseconds(350),
                ShouldRetryAfterHeader = true,
                ShouldHandle = static args => ValueTask.FromResult(
                    args.Outcome.Exception is HttpRequestException ||
                    args.Outcome.Result?.StatusCode is
                        HttpStatusCode.RequestTimeout or
                        HttpStatusCode.TooManyRequests or
                        HttpStatusCode.BadGateway or
                        HttpStatusCode.ServiceUnavailable or
                        HttpStatusCode.GatewayTimeout),
            });

            pipeline.AddCircuitBreaker(new HttpCircuitBreakerStrategyOptions
            {
                SamplingDuration = TimeSpan.FromSeconds(30),
                FailureRatio = 0.5,
                MinimumThroughput = 10,
                BreakDuration = TimeSpan.FromSeconds(30),
            });

            pipeline.AddTimeout(TimeSpan.FromSeconds(opts.AttemptTimeoutSeconds));
        });

        services.AddScoped<TInterface>(sp => sp.GetRequiredService<TImplementation>());
    }

    private static string EnsureTrailingSlash(string url) =>
        url.Trim().EndsWith('/') ? url.Trim() : $"{url.Trim()}/";
}
