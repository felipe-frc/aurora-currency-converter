using Aurora.Domain.Assets;
using Aurora.Domain.MarketData;
using Aurora.Domain.ValueObjects;

namespace Aurora.Application.Abstractions;

public enum ExternalProviderErrorCode
{
    Timeout,
    RateLimited,
    InvalidPayload,
    UpstreamUnavailable,
    UnsupportedSymbol,
    Cancelled,
}

public sealed class ExternalProviderException : Exception
{
    public string Provider { get; }
    public ExternalProviderErrorCode ErrorCode { get; }
    public int? HttpStatus { get; }

    public ExternalProviderException(
        string provider,
        ExternalProviderErrorCode errorCode,
        string message,
        int? httpStatus = null,
        Exception? innerException = null)
        : base(message, innerException)
    {
        Provider = provider;
        ErrorCode = errorCode;
        HttpStatus = httpStatus;
    }
}

public sealed record EconomicSeriesDescriptor(
    string IndicatorCode,
    string SourceSeriesCode,
    string CountryCode,
    string NamePtBr,
    string NameEnUs,
    string Unit,
    DataGranularity Frequency,
    string TimeZoneId,
    string Provider,
    string Attribution);

public interface IExchangeRateProvider
{
    string ProviderSlug { get; }
    string DisplayName { get; }
    int Priority { get; }
    bool SupportsPair(CurrencyPair pair);

    Task<IReadOnlyList<ExchangeRate>> FetchLatestRatesAsync(
        CurrencyCode baseCurrency,
        IReadOnlyCollection<CurrencyCode> targetCurrencies,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<ExchangeRate>> FetchHistoricalRatesAsync(
        CurrencyPair pair,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken);
}

public interface IEconomicIndicatorProvider
{
    string ProviderSlug { get; }
    IReadOnlyCollection<EconomicSeriesDescriptor> SupportedSeries { get; }

    Task<IReadOnlyList<EconomicIndicatorObservation>> FetchObservationsAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken);
}

public interface IGlobalEconomicProvider
{
    string ProviderSlug { get; }
    Task<IReadOnlyList<EconomicIndicatorObservation>> FetchGlobalObservationsAsync(
        Observatory.ObservatoryIndicator indicator, DateOnly from, DateOnly to, CancellationToken cancellationToken);
}

public interface IReferenceExchangeRateProvider
{
    Task<IReadOnlyList<ExchangeRate>> FetchGlobalReferenceRatesAsync(DateOnly? from, CancellationToken cancellationToken);
}

public interface IFinancialDataStore
{
    Task<IReadOnlyList<CurrencyMetadata>> GetActiveCurrenciesAsync(CancellationToken cancellationToken);

    Task<IReadOnlyList<ExchangeRate>> GetLatestRatesForBaseAsync(
        CurrencyCode baseCurrency,
        IReadOnlyCollection<CurrencyCode>? quoteCurrencies,
        CancellationToken cancellationToken);

    Task<ExchangeRate?> GetLatestPairRateAsync(CurrencyPair pair, CancellationToken cancellationToken);

    Task<(IReadOnlyList<ExchangeRate> Items, int TotalCount)> GetHistoricalRatesPageAsync(
        CurrencyPair pair,
        DateOnly fromDate,
        DateOnly toDate,
        int page,
        int pageSize,
        string? preferredProvider,
        CancellationToken cancellationToken);

    Task<(DateOnly? MinDate, DateOnly? MaxDate, int Count)> GetHistoricalRateCoverageAsync(
        CurrencyPair pair,
        DateOnly fromDate,
        DateOnly toDate,
        string? preferredProvider,
        CancellationToken cancellationToken);

    Task<int> UpsertExchangeRatesAsync(
        IReadOnlyCollection<ExchangeRate> rates,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<EconomicIndicatorObservation>> GetLatestEconomicIndicatorsAsync(
        CancellationToken cancellationToken);

    async Task<IReadOnlyList<EconomicIndicatorObservation>> GetLatestEconomicIndicatorsAsync(
        string prefix, string? countryCode, CancellationToken cancellationToken) =>
        (await GetLatestEconomicIndicatorsAsync(cancellationToken)).Where(o => o.IndicatorCode.StartsWith(prefix, StringComparison.Ordinal)
            && (countryCode is null || o.CountryCode == countryCode)).ToArray();

    Task<(IReadOnlyList<EconomicIndicatorObservation> Items, int TotalCount)> GetEconomicHistoryPageAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        int page,
        int pageSize,
        CancellationToken cancellationToken);

    Task<(DateOnly? MinDate, DateOnly? MaxDate, int Count)> GetEconomicHistoryCoverageAsync(
        string indicatorCode,
        DateOnly fromDate,
        DateOnly toDate,
        CancellationToken cancellationToken);

    Task<int> UpsertEconomicObservationsAsync(
        IReadOnlyCollection<EconomicIndicatorObservation> observations,
        CancellationToken cancellationToken);

    Task<bool> TryExecuteWithIngestionLeaseAsync(
        string jobKey,
        string providerSlug,
        Func<CancellationToken, Task<int>> ingestionWork,
        CancellationToken cancellationToken);
}

public interface IFinancialCache
{
    Task<T> GetOrCreateAsync<T>(
        string key,
        TimeSpan ttl,
        Func<CancellationToken, Task<T>> factory,
        CancellationToken cancellationToken)
        where T : class;

    Task RemoveAsync(string key, CancellationToken cancellationToken);
}

public interface IFinancialTelemetry
{
    void RecordCacheHit(string keyNamespace);
    void RecordCacheMiss(string keyNamespace);
    void RecordCacheError(string keyNamespace);
    void RecordProviderCall(string provider, string status, double durationMs);
    void RecordIngestionRun(string jobKey, string status, int recordsUpserted, double durationMs);
    void RecordRateLimitRejection(string scope) { }
    void RecordFallbackUsed(string domain, string reason) { }
}
