# ADR-0004: PostgreSQL Persistence, Redis Distributed Cache, and Coordinated Ingestion

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Aurora FX requires durable storage for historical FX and macroeconomic time series, low-latency shared caching across multiple API instances without hammering public institutional APIs, and protection against duplicate background ingestion runs.

## Decision

1. **PostgreSQL + EF Core (Npgsql)** as the durable system of record:
   - Relational schema with explicit `NUMERIC` precision, foreign keys, composite `(pair, reference_timestamp DESC)` indexes, and natural `UNIQUE` constraints enabling idempotent `UPSERT` ingestion.
   - Versioned EF Core migrations applied via an isolated one-shot migration step, never via `EnsureCreated` or concurrent startup hooks across web replicas.
   - Standard PostgreSQL tables without premature TimescaleDB or partitioning until measured row volume justifies them.
2. **Redis** as a non-authoritative distributed cache:
   - Versioned keys (`aurora:v1:*`), TTLs aligned with upstream update cadences, single-flight lock protection against cache stampede, and graceful fallback to PostgreSQL if Redis becomes unavailable.
3. **Coordinated `BackgroundService` ingestion**:
   - Native ASP.NET Core hosted workers coordinated via distributed lock (PostgreSQL advisory lock / Redis lease) so multi-replica deployments never run duplicate upstream fetches, recording sanitized execution telemetry in `ingestion_runs`.

## Alternatives Considered

- **In-memory `IMemoryCache` only**: rejected because multiple API replicas would maintain inconsistent caches and multiply upstream calls.
- **Kafka / Hangfire / Quartz external clusters**: rejected as unnecessary operational complexity for scheduled periodic financial series ingestion.

## Consequences & Trade-offs

- **Positive**: Durable historical queries, multi-instance cache consistency, resilient upstream quota protection, and real integration verification via Testcontainers (PostgreSQL + Redis).
- **Trade-off**: Local full-stack execution and integration tests require Docker Engine (or dedicated local PostgreSQL + Redis instances) alongside `.NET 10 SDK`.
