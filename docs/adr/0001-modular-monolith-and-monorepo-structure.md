# ADR-0001: Modular Monolith Architecture and Monorepo Layout

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Aurora Currency Converter is evolving into **Aurora FX**, a public financial intelligence platform encompassing FX conversions, historical series, macroeconomic indicators, and multi-asset analytics. Maintaining logic exclusively inside a browser SPA exposes upstream providers to client-side rate limits, prevents durable historical series and distributed caching, and relies on binary floating-point arithmetic. Conversely, adopting distributed microservices, Kubernetes, or Kafka at this stage would add operational overhead disproportionate to a single-maintainer public platform.

## Decision

1. Organize the repository as a **full-stack monorepo**:
   - `frontend/`: React 19 + TypeScript + Vite SPA, with a root `vercel.json` preserving zero-downtime deployment on Vercel without mutating remote project root settings.
   - `backend/`: ASP.NET Core 10 LTS **Modular Monolith** split into `Aurora.Domain`, `Aurora.Application`, `Aurora.Infrastructure`, and `Aurora.Api`, with business feature slices (`FinancialEngine`, `ExchangeRates`, `EconomicIndicators`, `MarketData`, `HistoricalData`, `Analytics`, `FinancialCalculators`, `DataIngestion`) and automated boundary checks (`Aurora.ArchitectureTests`).
   - `docs/architecture/` and `docs/adr/`: durable architectural documentation.
2. Avoid premature abstractions: no microservices, no Kafka/Event Sourcing, no generic repository over EF Core, and no mediator/CQRS boilerplate where direct application services suffice.

## Alternatives Considered

- **Separate repositories for frontend and backend**: rejected due to contract drift across `/api/v1`, duplicated governance/security pipelines, and harder atomic end-to-end validation.
- **Microservices per asset class**: rejected due to network serialization overhead, distributed deployment complexity, and infrastructure cost without traffic justification.

## Consequences & Trade-offs

- **Positive**: Strong compile-time and architecture-test boundaries, single deployment unit for the API, atomic cross-stack PRs, and straightforward future module extraction if traffic ever demands it.
- **Trade-off**: CI workflows and Dependabot must scope working directories (`frontend/` vs `backend/`) while preserving required branch-protection check names.
