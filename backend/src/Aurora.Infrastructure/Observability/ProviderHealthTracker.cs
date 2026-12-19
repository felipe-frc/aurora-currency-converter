using System.Collections.Concurrent;
using Aurora.Domain.MarketData;

namespace Aurora.Infrastructure.Observability;

public sealed record ProviderRuntimeTelemetry(
    DateTimeOffset? LastAttemptAtUtc,
    DateTimeOffset? LastSuccessAtUtc,
    DateTimeOffset? LastFailureAtUtc,
    string? LastOutcome,
    int ConsecutiveFailures,
    int TotalSuccesses,
    int TotalFailures);

/// <summary>
/// Tracks live runtime call outcomes per provider slug so operational availability
/// is derived from real ingestion/API evidence rather than static configuration alone.
/// </summary>
public sealed class ProviderHealthTracker
{
    private readonly ConcurrentDictionary<string, ProviderRuntimeTelemetry> _state = new(StringComparer.OrdinalIgnoreCase);

    public void RecordCall(string providerSlug, string outcome)
    {
        if (string.IsNullOrWhiteSpace(providerSlug))
        {
            return;
        }

        var now = DateTimeOffset.UtcNow;
        var isSuccess = string.Equals(outcome, "ok", StringComparison.OrdinalIgnoreCase);
        var isEmpty = string.Equals(outcome, "empty", StringComparison.OrdinalIgnoreCase);

        _state.AddOrUpdate(
            providerSlug,
            _ => new ProviderRuntimeTelemetry(
                LastAttemptAtUtc: now,
                LastSuccessAtUtc: isSuccess ? now : null,
                LastFailureAtUtc: (!isSuccess && !isEmpty) ? now : null,
                LastOutcome: outcome,
                ConsecutiveFailures: (!isSuccess && !isEmpty) ? 1 : 0,
                TotalSuccesses: isSuccess ? 1 : 0,
                TotalFailures: (!isSuccess && !isEmpty) ? 1 : 0),
            (_, prev) =>
            {
                if (isSuccess)
                {
                    return prev with
                    {
                        LastAttemptAtUtc = now,
                        LastSuccessAtUtc = now,
                        LastOutcome = outcome,
                        ConsecutiveFailures = 0,
                        TotalSuccesses = prev.TotalSuccesses + 1,
                    };
                }

                if (isEmpty)
                {
                    return prev with
                    {
                        LastAttemptAtUtc = now,
                        LastOutcome = outcome,
                        ConsecutiveFailures = 0,
                    };
                }

                return prev with
                {
                    LastAttemptAtUtc = now,
                    LastFailureAtUtc = now,
                    LastOutcome = outcome,
                    ConsecutiveFailures = prev.ConsecutiveFailures + 1,
                    TotalFailures = prev.TotalFailures + 1,
                };
            });
    }

    public ProviderRuntimeTelemetry? GetSnapshot(string providerSlug) =>
        _state.TryGetValue(providerSlug, out var snapshot) ? snapshot : null;

    public ProviderGovernanceInfo Enrich(
        ProviderGovernanceInfo baseline,
        DateTimeOffset? lastPersistedIngestedUtc = null,
        string? lastValidObservationDate = null,
        string? knownLimitation = null)
    {
        var configState = baseline.OperationalState switch
        {
            ProviderOperationalState.CredentialRequired => ProviderConfigurationState.CredentialRequired,
            ProviderOperationalState.LicenseRestricted => ProviderConfigurationState.LicenseRestricted,
            _ => ProviderConfigurationState.Enabled,
        };

        if (configState != ProviderConfigurationState.Enabled)
        {
            return baseline with
            {
                ConfigurationState = configState,
                HealthStatus = ProviderHealthStatus.NotYetValidated,
                LastValidObservationDate = lastValidObservationDate,
                FreshnessState = "not_applicable",
                KnownLimitation = knownLimitation ?? baseline.UnavailabilityReason,
            };
        }

        var runtime = GetSnapshot(baseline.Slug);
        var lastSuccess = runtime?.LastSuccessAtUtc ?? lastPersistedIngestedUtc;
        var lastAttempt = runtime?.LastAttemptAtUtc ?? lastPersistedIngestedUtc;

        ProviderHealthStatus health;
        string freshness;
        var opState = baseline.OperationalState;

        if (runtime is null && lastPersistedIngestedUtc is null)
        {
            health = ProviderHealthStatus.NotYetValidated;
            freshness = "awaiting_first_validation";
        }
        else if (runtime is not null &&
                 (string.Equals(runtime.LastOutcome, "http_429", StringComparison.OrdinalIgnoreCase) ||
                  string.Equals(runtime.LastOutcome, "rate_limited", StringComparison.OrdinalIgnoreCase)))
        {
            health = ProviderHealthStatus.RateLimitReached;
            freshness = lastSuccess.HasValue ? "degraded_cached" : "unavailable";
            opState = ProviderOperationalState.Degraded;
        }
        else if (runtime is not null && runtime.ConsecutiveFailures > 0)
        {
            health = lastSuccess.HasValue
                ? ProviderHealthStatus.PartiallyOperational
                : ProviderHealthStatus.TemporarilyUnavailable;
            freshness = lastSuccess.HasValue ? "serving_persisted_fallback" : "unavailable";
            opState = ProviderOperationalState.Degraded;
        }
        else if (lastSuccess.HasValue && (DateTimeOffset.UtcNow - lastSuccess.Value) > TimeSpan.FromHours(48))
        {
            health = ProviderHealthStatus.StaleData;
            freshness = "stale";
            opState = ProviderOperationalState.Degraded;
        }
        else
        {
            health = ProviderHealthStatus.Operational;
            freshness = "fresh";
            opState = ProviderOperationalState.Active;
        }

        return baseline with
        {
            OperationalState = opState,
            ConfigurationState = configState,
            HealthStatus = health,
            LastAttemptAtUtc = lastAttempt,
            LastSuccessAtUtc = lastSuccess,
            LastValidObservationDate = lastValidObservationDate,
            FreshnessState = freshness,
            KnownLimitation = knownLimitation ?? baseline.KnownLimitation,
        };
    }
}
