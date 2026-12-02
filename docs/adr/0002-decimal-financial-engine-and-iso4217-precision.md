# ADR-0002: Authoritative Decimal Financial Engine and ISO 4217 Precision Policy

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

JavaScript `number` uses IEEE-754 binary floating-point (`double`), causing representation inaccuracies (e.g., `0.1 * 0.2 !== 0.02`), accepting `NaN`/`Infinity` when unguarded by `Number.isFinite`, and previously applying a fixed 2-decimal format to all currencies (violating ISO 4217 for 0-decimal currencies like `JPY`).

## Decision

1. **Backend authoritative math**: All monetary amounts and exchange rates in `Aurora.Domain` use 128-bit base-10 `decimal` encapsulated in value objects (`CurrencyCode`, `Money`, `CurrencyPair`, `ExchangeRate`).
2. **Separation of rate precision vs. monetary precision**:
   - Exchange rates retain high precision (`NUMERIC(28, 10)` in PostgreSQL; minimum 6–10 fractional digits in intermediate direct, inverse `1 / rate`, and triangulated cross-rate calculations) with **zero premature intermediate rounding**.
   - Monetary outputs round **only once at the final step** using ISO 4217 `minorUnits` per target currency (`JPY = 0`, `BRL/USD/EUR = 2`, etc.) under an explicit `MidpointRounding.ToEven` (banker's rounding) policy.
3. **Lossless JSON wire format**: `/api/v1` contracts serialize `amount`, `convertedAmount`, and `rate` as invariant decimal strings (`"18.54"`, `"0.185400"`).
4. **Boundary validation**: Enforce strict finite positive bounds (`0 < amount <= 10^12`, `0 < rate <= 10^9`) at both frontend input boundaries and backend domain constructors.

## Alternatives Considered

- **Integer minor-unit arithmetic (`long` cents) everywhere**: rejected because FX rates, crypto units, and macroeconomic indices require fractional precision across heterogeneous scales (`10^-8` to `10^-10`) where `decimal` is clearer and safer against scale mismatch.
- **Client-side `Big.js` / `decimal.js` without backend calculation**: rejected as primary architecture because the backend must remain the single authoritative source of truth for rates, provenance, and rounding.

## Consequences & Trade-offs

- **Positive**: Exact base-10 arithmetic, deterministic rounding compliant with ISO 4217, protection against overflow/`NaN`/`Infinity`, and property-testable invariants (identity, positivity, bounded inverse/cross-rate tolerance).
- **Trade-off**: Slightly higher CPU cost of `decimal` over IEEE-754 `double` (negligible for REST/ingestion workloads) and string-to-number parsing for UI formatting.
