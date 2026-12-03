using System.Globalization;
using System.Threading.RateLimiting;
using Aurora.Api.Contracts;
using Aurora.Api.Endpoints;
using Aurora.Api.Infrastructure;
using Aurora.Application.EconomicIndicators;
using Aurora.Application.ExchangeRates;
using Aurora.Domain.Common;
using Aurora.Infrastructure;
using Aurora.Infrastructure.Observability;
using Aurora.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;
using StackExchange.Redis;

var builder = WebApplication.CreateBuilder(args);

if (args.Contains("--migrate-only", StringComparer.OrdinalIgnoreCase))
{
    var migrationConn = builder.Configuration.GetConnectionString("AuroraDb");
    if (string.IsNullOrWhiteSpace(migrationConn))
    {
        Console.Error.WriteLine("ConnectionStrings:AuroraDb is required for --migrate-only.");
        Environment.ExitCode = 1;
        return;
    }

    try
    {
        var dbOptions = new DbContextOptionsBuilder<AuroraDbContext>()
            .UseNpgsql(migrationConn, npgsql =>
                npgsql.MigrationsAssembly(typeof(AuroraDbContext).Assembly.FullName))
            .Options;

        await using var db = new AuroraDbContext(dbOptions);
        await db.Database.MigrateAsync();
        Console.WriteLine("AuroraDb migrations applied successfully.");
        return;
    }
    catch (Exception ex)
    {
        Console.Error.WriteLine($"AuroraDb migration failed: {ex.GetType().Name}. See database availability and configuration without logging credentials.");
        Environment.ExitCode = 1;
        return;
    }
}

builder.WebHost.ConfigureKestrel(kestrel =>
{
    kestrel.AddServerHeader = false;
    kestrel.Limits.MaxRequestBodySize = 64 * 1024; // 64 KB hard limit against payload abuse
});

builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole(opts =>
{
    opts.IncludeScopes = true;
    opts.TimestampFormat = "yyyy-MM-ddTHH:mm:ss.fffZ";
    opts.UseUtcTimestamp = true;
});

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalProblemDetailsHandler>();
builder.Services.AddOpenApi();

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173", "http://localhost:3000"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("AuroraPublicPortal", policy =>
    {
        policy.WithOrigins(allowedOrigins)
            .WithMethods("GET", "POST", "OPTIONS")
            .WithHeaders("Content-Type", "Accept", CorrelationAndSecurityMiddleware.CorrelationHeader);
    });
});

var permitLimit = builder.Configuration.GetValue("RateLimiting:PermitLimit", 60);
var windowSeconds = builder.Configuration.GetValue("RateLimiting:WindowSeconds", 60);

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, ct) =>
    {
        context.HttpContext.Response.Headers.RetryAfter = windowSeconds.ToString(CultureInfo.InvariantCulture);
        context.HttpContext.Response.ContentType = "application/problem+json";
        var problem = new ProblemDetails
        {
            Status = StatusCodes.Status429TooManyRequests,
            Title = "Rate limit exceeded",
            Detail = "Too many requests from this client IP. Please retry after the indicated window.",
            Type = "https://aurora-fx.dev/problems/rate_limit_exceeded",
            Instance = context.HttpContext.Request.Path,
        };
        problem.Extensions["errorCode"] = "rate_limit_exceeded";
        problem.Extensions["correlationId"] = context.HttpContext.TraceIdentifier;
        await context.HttpContext.Response.WriteAsJsonAsync(
            problem,
            options: null,
            contentType: "application/problem+json",
            cancellationToken: ct);
    };

    options.AddPolicy("PublicApi", httpContext =>
    {
        var ipKey = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(ipKey, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = Math.Max(1, permitLimit),
            Window = TimeSpan.FromSeconds(Math.Max(1, windowSeconds)),
            QueueLimit = 0,
            AutoReplenishment = true,
        });
    });
});

builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService("Aurora.Api", serviceVersion: "3.0.0-alpha.1"))
    .WithTracing(tracing => tracing
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation(options =>
        {
            options.FilterHttpRequestMessage = request => request.RequestUri?.Host is not
                ("api.eia.gov" or "apps.bea.gov");
        }))
    .WithMetrics(metrics => metrics
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddMeter(AuroraMetrics.MeterName));

builder.Services.AddAuroraInfrastructure(builder.Configuration);

var app = builder.Build();

app.UseMiddleware<CorrelationAndSecurityMiddleware>();
app.UseExceptionHandler();

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseCors("AuroraPublicPortal");
app.UseRateLimiter();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi("/openapi/v1.json");
}

app.MapGet("/health/live", () => Results.Ok(new { status = "Healthy" }))
    .ExcludeFromDescription();

app.MapGet("/health/ready", async (
    AuroraDbContext db,
    IServiceProvider services,
    CancellationToken ct) =>
{
    var canConnectDb = await db.Database.CanConnectAsync(ct);
    if (!canConnectDb)
    {
        return Results.Json(new { status = "Unhealthy", database = "Unreachable" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }

    var mux = services.GetService<IConnectionMultiplexer>();
    var cacheState = mux is { IsConnected: true } ? "Connected" : "Degraded";
    return Results.Ok(new { status = "Healthy", database = "Ready", cache = cacheState });
}).ExcludeFromDescription();

var v1 = app.MapGroup("/api/v1")
    .RequireRateLimiting("PublicApi");

v1.MapGet("/currencies", async (ExchangeRateService service, CancellationToken ct) =>
{
    var currencies = await service.GetCurrenciesAsync(ct);
    var dto = new CurrenciesResponseDto(
        currencies.Select(c => new CurrencyDto(
            c.Code.Value,
            c.NumericCode,
            c.MinorUnits,
            new Dictionary<string, string>
            {
                ["pt-BR"] = c.NamePtBr,
                ["en-US"] = c.NameEnUs,
            })).ToArray());

    return Results.Ok(dto);
});

v1.MapGet("/rates/latest", async (
    string? @base,
    string? symbols,
    ExchangeRateService service,
    CancellationToken ct) =>
{
    var baseCode = string.IsNullOrWhiteSpace(@base) ? "USD" : @base;
    var parsedSymbols = string.IsNullOrWhiteSpace(symbols)
        ? null
        : symbols.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    var snapshot = await service.GetLatestRatesAsync(baseCode, parsedSymbols, ct);
    var formattedRates = snapshot.Rates.ToDictionary(
        kv => kv.Key,
        kv => DecimalFormatting.FormatRate(kv.Value),
        StringComparer.Ordinal);

    return Results.Ok(new LatestRatesResponseDto(
        snapshot.Base,
        snapshot.QuoteTimestamp,
        snapshot.IngestedAtUtc,
        snapshot.Provider,
        snapshot.UpdateFrequency,
        snapshot.IsStale,
        formattedRates));
});

v1.MapGet("/rates/history", async (
    string @base,
    string quote,
    string from,
    string to,
    int? page,
    int? pageSize,
    ExchangeRateService service,
    CancellationToken ct) =>
{
    if (!DateOnly.TryParseExact(from, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var fromDate) ||
        !DateOnly.TryParseExact(to, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var toDate))
    {
        throw new DomainException("invalid_date_format", "Dates 'from' and 'to' must follow ISO format YYYY-MM-DD.");
    }

    var history = await service.GetHistoricalRatesAsync(
        @base,
        quote,
        fromDate,
        toDate,
        page ?? 1,
        pageSize ?? 30,
        ct);

    return Results.Ok(new HistoricalRatesResponseDto(
        history.Base,
        history.Quote,
        history.Provider,
        history.Granularity,
        history.Page,
        history.PageSize,
        history.TotalItems,
        history.Points
            .Select(p => new HistoricalPointResponseDto(
                p.ReferenceDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                DecimalFormatting.FormatRate(p.Rate)))
            .ToArray()));
});

v1.MapPost("/convert", async (
    ConvertRequestDto request,
    ExchangeRateService service,
    CancellationToken ct) =>
{
    if (request is null)
    {
        throw new DomainException("invalid_request_payload", "Conversion payload is required.");
    }

    var computation = await service.ConvertAsync(request.From, request.To, request.Amount, ct);
    return Results.Ok(MapConversionResponse(computation));
});

v1.MapPost("/convert/batch", async (
    BatchConvertRequestDto request,
    ExchangeRateService service,
    CancellationToken ct) =>
{
    if (request?.Items is null)
    {
        throw new DomainException("empty_batch", "Batch items array is required.");
    }

    var inputs = request.Items
        .Select(i => new BatchConversionInputItem(i.From, i.To, i.Amount))
        .ToArray();

    var computations = await service.ConvertBatchAsync(inputs, ct);
    return Results.Ok(new BatchConvertResponseDto(computations.Select(MapConversionResponse).ToArray()));
});

v1.MapGet("/economics/indicators", async (EconomicIndicatorService service, CancellationToken ct) =>
{
    var indicators = await service.GetLatestIndicatorsAsync(ct);
    var items = indicators.Select(i => new EconomicIndicatorSummaryDto(
        i.IndicatorCode,
        i.SourceSeriesCode,
        i.CountryCode,
        new Dictionary<string, string>
        {
            ["pt-BR"] = i.NamePtBr,
            ["en-US"] = i.NameEnUs,
        },
        i.Unit,
        i.Frequency.ToString().ToLowerInvariant(),
        DecimalFormatting.FormatIndicator(i.Value),
        i.ReferenceDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        i.IngestedAtUtc,
        i.Provider,
        i.Attribution)).ToArray();

    return Results.Ok(new EconomicIndicatorsListResponseDto(items));
});

v1.MapGet("/economics/history", async (
    string code,
    string from,
    string to,
    int? page,
    int? pageSize,
    EconomicIndicatorService service,
    CancellationToken ct) =>
{
    if (!DateOnly.TryParseExact(from, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var fromDate) ||
        !DateOnly.TryParseExact(to, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var toDate))
    {
        throw new DomainException("invalid_date_format", "Dates 'from' and 'to' must follow ISO format YYYY-MM-DD.");
    }

    var history = await service.GetIndicatorHistoryAsync(
        code,
        fromDate,
        toDate,
        page ?? 1,
        pageSize ?? 60,
        ct);

    return Results.Ok(new EconomicHistoryResponseDto(
        history.IndicatorCode,
        new Dictionary<string, string>
        {
            ["pt-BR"] = history.NamePtBr,
            ["en-US"] = history.NameEnUs,
        },
        history.Unit,
        history.Frequency,
        history.Provider,
        history.Attribution,
        history.Page,
        history.PageSize,
        history.TotalItems,
        history.Points
            .Select(p => new EconomicHistoryPointDto(
                p.ReferenceDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                DecimalFormatting.FormatIndicator(p.Value)))
            .ToArray()));
});

v1.MapPlatformEndpoints();

await app.RunAsync();

static ConvertResponseDto MapConversionResponse(Aurora.Domain.FinancialEngine.ConversionComputation computation) =>
    new(
        computation.Source.Currency.Value,
        computation.Target.Currency.Value,
        DecimalFormatting.FormatMonetary(computation.Source.Amount, Iso4217MinorUnitsSafe(computation.Source.Currency)),
        DecimalFormatting.FormatMonetary(computation.Target.Amount, computation.MinorUnits),
        DecimalFormatting.FormatRate(computation.EffectiveRate),
        computation.MinorUnits,
        computation.RoundingPolicy.ToString(),
        computation.QuoteTimestamp,
        computation.Provider,
        computation.IsStale,
        computation.ResolutionMode);

static int Iso4217MinorUnitsSafe(Aurora.Domain.ValueObjects.CurrencyCode code) =>
    Aurora.Domain.ValueObjects.Iso4217Catalog.GetMinorUnits(code);

public partial class Program;
