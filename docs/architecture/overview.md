# Meridian (Aurora FX 3.0) — System Architecture Overview

## 1. Product Direction

**Meridian — Global Financial Intelligence** (internal assemblies retain the `Aurora.*` namespace for compatibility) is a **public financial intelligence portal** providing authoritative currency conversion, exchange rate series, macroeconomic indicators, and an extensible unified financial market foundation (equities, indices, cryptocurrencies, commodities, comparative analytics, and financial calculators). No private user portfolios, personal expense tracking, or administrative back-office accounts belong to the initial scope.

---

## 2. C4 System Context

```mermaid
flowchart TD
    Visitor["Public Visitor (Browser)"]
    AuroraPortal["Aurora FX Platform\n(Public Financial Intelligence Portal)"]
    Frankfurter["Frankfurter API v2\n(ECB & Official Central Bank FX)"]
    BcbApi["Banco Central do Brasil\n(SGS & Olinda PTAX Open Data)"]
    FutureProviders["Authorized Market Providers\n(Equities / Crypto / Commodities)"]

    Visitor -->|"Queries FX conversions, rates, indicators (HTTPS)"| AuroraPortal
    AuroraPortal -->|"Fetches daily & historical FX reference rates (HTTPS)"| Frankfurter
    AuroraPortal -->|"Fetches PTAX & macroeconomic series (HTTPS)"| BcbApi
    AuroraPortal -.->|"Conditional future adapters (API key & license gated)"| FutureProviders
```

---

## 3. C4 Container Architecture

```mermaid
flowchart LR
    subgraph Client["Client Tier"]
        SPA["Frontend SPA\n(React 19, TypeScript, Vite 8)\nfrontend/"]
    end

    subgraph Platform["Aurora FX Modular Monolith (.NET 10 LTS)"]
        API["Aurora.Api\n(REST /api/v1, OpenAPI, Rate Limiting, ProblemDetails)"]
        App["Aurora.Application\n(Use Cases, Validation, Cache Coordination)"]
        Domain["Aurora.Domain\n(Decimal Financial Engine, ISO 4217, Unified Asset Model)"]
        Infra["Aurora.Infrastructure\n(EF Core Npgsql, Redis Cache, Resilient HttpClients, Ingestion Workers)"]
    end

    subgraph Data["Data & Cache Tier (Internal Network Only)"]
        PG[("PostgreSQL 17/18\nDurable Quotes, Series & Audit")]
        Redis[("Redis 7\nDistributed Cache & Single-Flight Locks")]
    end

    SPA -->|"HTTPS JSON (/api/v1/*)"| API
    API --> App
    App --> Domain
    Infra --> App
    Infra --> Domain
    API --> Infra
    Infra -->|"Npgsql (TCP 5432)"| PG
    Infra -->|"StackExchange.Redis (TCP 6379)"| Redis
```

---

## 4. Modular Monolith & Dependency Rules

Projects under `backend/`:

- **`Aurora.Domain`**: Pure C# domain model with **zero external framework dependencies** (no EF Core, no ASP.NET Core, no HTTP, no Redis). Contains value objects (`CurrencyCode`, `Money`, `CurrencyPair`, `AssetIdentifier`, `ExchangeRate`, `MarketQuote`), ISO 4217 metadata, and the 128-bit `decimal` `FinancialConversionEngine`.
- **`Aurora.Application`**: Orchestrates feature slices (`FinancialEngine`, `ExchangeRates`, `EconomicIndicators`, `MarketData`, `HistoricalData`, `Analytics`, `FinancialCalculators`, `DataIngestion`) via explicit ports (`IExchangeRateProvider`, `IEconomicIndicatorProvider`, `IFinancialCache`, `IFinancialReadStore`). No generic repository wrapper over EF Core; no unnecessary mediator library.
- **`Aurora.Infrastructure`**: Implements EF Core `AuroraDbContext` (PostgreSQL), `RedisFinancialCache`, typed resilient `HttpClient` adapters (`FrankfurterProvider`, `BcbSgsProvider`, `BcbPtaxProvider`), and coordinated `BackgroundService` ingestion workers.
- **`Aurora.Api`**: Composition root, `/api/v1` endpoints, RFC 9457 `ProblemDetails`, rate limiting, explicit CORS, security headers, OpenTelemetry, and `/health/live` + `/health/ready`.

Architectural boundaries are enforced automatically via `Aurora.ArchitectureTests` (`NetArchTest.Rules`).

---

## 5. Data Ingestion Flow

```mermaid
sequenceDiagram
    participant Scheduler as IngestionHostedService
    participant Lock as PostgreSQL Advisory / Redis Lock
    participant Provider as Typed Resilient HttpClient
    participant Validator as Domain Contract Validator
    participant DB as PostgreSQL (AuroraDbContext)
    participant Cache as Redis Distributed Cache

    Scheduler->>Lock: Acquire distributed ingestion lease (per source)
    alt Lease already held by another replica
        Lock-->>Scheduler: Skip duplicate run
    else Lease acquired
        Scheduler->>Provider: GET upstream series (Timeout + Retry + CircuitBreaker)
        Provider-->>Scheduler: Raw provider payload + HTTP headers
        Scheduler->>Validator: Normalize & validate finite positive decimals + source timestamp
        Scheduler->>DB: Upsert idempotent records (ON CONFLICT / natural unique key) + IngestionRun state
        Scheduler->>Cache: Refresh versioned cache keys (aurora:v1:*) with cadence-aligned TTL
        Scheduler->>Lock: Release lease
    end
```

---

## 6. PostgreSQL Persistence Model

Core tables and constraints:

- **`currencies`**: `code CHAR(3) PK`, `numeric_code CHAR(3) UNIQUE NOT NULL`, `minor_units SMALLINT NOT NULL CHECK (minor_units BETWEEN 0 AND 4)`, `name_pt VARCHAR(80)`, `name_en VARCHAR(80)`, `is_active BOOLEAN NOT NULL`.
- **`providers`**: `id UUID PK`, `slug VARCHAR(40) UNIQUE NOT NULL`, `display_name VARCHAR(100) NOT NULL`, `license_type VARCHAR(60) NOT NULL`, `attribution_text VARCHAR(250) NOT NULL`, `allows_public_display BOOLEAN NOT NULL`, `allows_redistribution BOOLEAN NOT NULL`.
- **`assets`**: `id UUID PK`, `canonical_id VARCHAR(64) UNIQUE NOT NULL` (e.g., `FX:USD`, `EQ:B3:PETR4`, `CRYPTO:BTC`, `ECON:BR:SELIC`), `asset_class VARCHAR(24) NOT NULL`, `market_code VARCHAR(24)`, `quote_currency CHAR(3) FK NULL`.
- **`exchange_rates`**: `id BIGSERIAL PK`, `base_currency CHAR(3) FK NOT NULL`, `quote_currency CHAR(3) FK NOT NULL`, `rate NUMERIC(28, 10) NOT NULL CHECK (rate > 0)`, `reference_timestamp TIMESTAMPTZ NOT NULL`, `ingested_at_utc TIMESTAMPTZ NOT NULL`, `granularity VARCHAR(16) NOT NULL`, `provider_id UUID FK NOT NULL`, `UNIQUE (base_currency, quote_currency, reference_timestamp, provider_id)`, composite index `ix_exchange_rates_pair_ref_desc (base_currency, quote_currency, reference_timestamp DESC)`.
- **`economic_indicators`**: `id BIGSERIAL PK`, `indicator_code VARCHAR(40) NOT NULL`, `source_series_code VARCHAR(32) NOT NULL`, `country_code CHAR(2) NOT NULL`, `unit VARCHAR(24) NOT NULL`, `frequency VARCHAR(16) NOT NULL`, `value NUMERIC(24, 8) NOT NULL`, `reference_date DATE NOT NULL`, `ingested_at_utc TIMESTAMPTZ NOT NULL`, `provider_id UUID FK NOT NULL`, `UNIQUE (indicator_code, reference_date, provider_id)`, index `ix_econ_code_date_desc (indicator_code, reference_date DESC)`.
- **`ingestion_runs`**: `id UUID PK`, `provider_id UUID FK NOT NULL`, `job_key VARCHAR(64) NOT NULL`, `started_at_utc TIMESTAMPTZ NOT NULL`, `completed_at_utc TIMESTAMPTZ NULL`, `status VARCHAR(24) NOT NULL`, `records_upserted INT NOT NULL`, `error_code VARCHAR(64) NULL`.

Migrations are versioned and applied through a dedicated one-shot migration runner (`dotnet ef database update` / migration CLI mode), never via `EnsureCreated` and never concurrently across web replicas.

---

## 7. Distributed Cache Strategy (Redis)

- **Key namespace**: `aurora:v1:fx:latest:{base}`, `aurora:v1:fx:history:{base}:{quote}:{from}:{to}`, `aurora:v1:econ:latest:{code}`.
- **TTL aligned with real source cadence**:
  - Daily central bank reference FX (Frankfurter / PTAX): fresh TTL `30m`, stale-while-revalidate window up to `24h` (explicitly marked `isStale: true` if upstream fails).
  - Monthly/daily macroeconomic indicators (BCB SGS): fresh TTL `1h`.
- **Stampede protection**: per-key single-flight semaphore + short distributed lock (`SET NX PX`) so concurrent cache misses trigger a single database/provider fetch.
- **Graceful Redis degradation**: if Redis is unreachable, `RedisFinancialCache` logs a sanitized warning, increments `aurora.cache.errors`, and falls back transparently to PostgreSQL without failing user requests.

---

## 8. Resilience, Security & Observability

- **External HTTP Resilience (`Microsoft.Extensions.Http.Resilience` / Polly v8)**:
  - Per-attempt timeout (`5s`), total request timeout (`12s`), `CancellationToken` propagation.
  - Exponential backoff (`2` retries max for idempotent `GET`s) with decorrelated jitter and explicit `Retry-After` header support on HTTP `429`.
  - Circuit breaker (`failureRatio: 0.5`, `minimumThroughput: 10`, `breakDuration: 30s`) and concurrency limiter per upstream host.
  - Fallback never mixes incompatible methodologies silently; any fallback preserves `provider`, `quoteTimestamp`, and `isStale`.
- **Security**:
  - Zero secrets in repository or `VITE_*` variables; `.NET User Secrets` locally and external environment variables in containers/cloud.
  - SSRF prevention: provider base URLs come strictly from validated startup configuration (`IOptions<ProviderOptions>` with `ValidateOnStart`), never from request parameters.
  - Fixed-window / sliding-window IP rate limiting on `/api/v1/*`, bounded batch sizes (max 25 items in `/api/v1/convert/batch`), bounded date ranges, explicit CORS origins, and RFC 9457 `ProblemDetails` without stack traces or connection strings.
- **Observability**:
  - Structured JSON logging with `X-Correlation-ID` propagation and secret sanitization. Generic provider HttpClient loggers are disabled; HTTP traces exclude EIA/BEA query-credential hosts.
  - OpenTelemetry tracing and metrics (`http.server.request.duration`, `aurora.cache.hits`, `aurora.cache.misses`, `aurora.cache.errors`, `aurora.provider.requests`, `aurora.ingestion.duration`).
  - Liveness (`/health/live`) and Readiness (`/health/ready` verifying PostgreSQL + Redis connectivity).

---

## 9. Reproducible Local Environment

`compose.yaml` orchestrates isolated Aurora services on an internal bridge network:

- `postgres` (`postgres:17-alpine`, internal port `5432`, health-checked via `pg_isready`, named volume `aurora_postgres_data`).
- `redis` (`redis:7.4-alpine`, internal port `6379`, health-checked via `redis-cli ping`).
- `migrator` (runs versioned EF Core migrations once after `postgres` is healthy, then exits `0`).
- `api` (multi-stage non-root ASP.NET Core 10 container, starts after `migrator` completes and `redis` is healthy, exposed on localhost `8080`).
- `frontend` (multi-stage build serving static SPA assets on localhost `3000`, configured against `/api/v1`).
