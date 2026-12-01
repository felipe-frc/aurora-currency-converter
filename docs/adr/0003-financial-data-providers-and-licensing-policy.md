# ADR-0003: Financial Data Providers, Provenance, and Licensing Policy

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

A public financial platform cannot rely on unverified scraping, simulated quotes disguised as live market data, or upstream APIs whose terms forbid public display or storage. Additionally, financial quotes must carry genuine upstream reference timestamps rather than client clock timestamps.

## Decision

1. **Initial authorized keyless providers**:
   - **Frankfurter API v2** (`api.frankfurter.dev/v2`) for global fiat FX reference and historical rates (ECB & central banks).
   - **Banco Central do Brasil (SGS & Olinda PTAX)** under **ODbL** for Brazilian official closing FX rates and macroeconomic indicators (Selic, IPCA, CDI, IGP-M), enforcing <= 10-year date windows and mandatory BCB attribution.
2. **Gated / deferred categories**:
   - Cryptocurrencies (**CoinGecko Demo API**), Brazilian equities (**brapi** / B3), international equities, and commodities require API keys, strict attribution badges, and/or commercial licensing. Their domain contracts are modeled cleanly, but **no fake/mocked production endpoints are exposed**.
3. **Strict provenance & transition**:
   - Every quote stores `referenceTimestamp`, `ingestedAtUtc`, `provider`, `updateFrequency`, and `isStale`.
   - The frontend uses `VITE_PLATFORM_API_URL` to switch explicitly to `/api/v1/convert` without silent fallback across incompatible methodologies, while preserving transitional standalone mode until the backend is deployed in cloud production.

## Alternatives Considered

- **HTML/Web scraping of finance portals**: rejected due to Terms-of-Service violations, legal risk, and brittle HTML selectors.
- **Returning synthetic random/mock stock & crypto data in production**: rejected as an integrity violation for a financial platform.

## Consequences & Trade-offs

- **Positive**: 100% legal compliance, zero credential cost for initial FX + macro vertical slices, honest user-facing provenance, and pluggable `IExchangeRateProvider` / `IMarketDataProvider` ports.
- **Trade-off**: Reference FX rates from central banks update on daily/bulletin schedules rather than sub-second institutional FX ticks, which is transparently communicated in UI and API metadata.
