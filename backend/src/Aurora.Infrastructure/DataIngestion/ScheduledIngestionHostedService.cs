using Aurora.Application.DataIngestion;
using Aurora.Infrastructure.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Aurora.Infrastructure.DataIngestion;

public sealed class ScheduledIngestionHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IOptions<IngestionOptions> _options;
    private readonly ILogger<ScheduledIngestionHostedService> _logger;

    public ScheduledIngestionHostedService(
        IServiceScopeFactory scopeFactory,
        IOptions<IngestionOptions> options,
        ILogger<ScheduledIngestionHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _options = options;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var config = _options.Value;
        if (!config.Enabled)
        {
            _logger.LogInformation("Scheduled background financial ingestion is disabled via configuration.");
            return;
        }

        if (config.InitialDelaySeconds > 0)
        {
            await Task.Delay(TimeSpan.FromSeconds(config.InitialDelaySeconds), stoppingToken);
        }

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(Math.Max(1, config.IntervalMinutes)));
        do
        {
            try
            {
                await using var scope = _scopeFactory.CreateAsyncScope();
                var coordinator = scope.ServiceProvider.GetRequiredService<FinancialIngestionCoordinator>();
                var upserted = await coordinator.RunCycleAsync(stoppingToken);
                _logger.LogInformation("Scheduled financial ingestion cycle completed ({RecordsUpserted} records upserted).", upserted);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception)
            {
                _logger.LogWarning("Scheduled financial ingestion cycle failed transiently; next cycle will retry.");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
