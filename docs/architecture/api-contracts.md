# Aurora FX 3.0 — Versioned REST API Contracts (`/api/v1`)

All endpoints under `/api/v1` serve the public Aurora FX portal, enforce strict input validation, require `CancellationToken` propagation, apply per-IP rate limiting, and return **RFC 9457 `ProblemDetails`** (`application/problem+json`) on errors without internal stack traces or connection strings.

## Precision & Serialization Rules

1. Authoritative calculations execute exclusively in backend 128-bit `decimal` arithmetic without intermediate rounding.
2. High-precision values (`amount`, `convertedAmount`, `rate`, `value`) are serialized as **canonical invariant decimal strings** (e.g., `"18.54"`, `"0.185400"`) so JSON parsers never suffer silent IEEE-754 precision loss.
3. Timestamps distinguish `quoteTimestamp` (official upstream reference instant/date in ISO-8601 UTC) from `ingestedAtUtc` (platform ingestion timestamp).

---

## Endpoints

### 1. `GET /api/v1/currencies`
Returns supported ISO 4217 currencies and formatting metadata.

**Response `200 OK`**:
```json
{
  "items": [
    {
      "code": "BRL",
      "numericCode": "986",
      "minorUnits": 2,
      "names": { "pt-BR": "Real Brasileiro", "en-US": "Brazilian Real" }
    },
    {
      "code": "JPY",
      "numericCode": "392",
      "minorUnits": 0,
      "names": { "pt-BR": "Iene Japonês", "en-US": "Japanese Yen" }
    }
  ]
}
```

---

### 2. `GET /api/v1/rates/latest?base=BRL&symbols=USD,EUR,JPY`
Returns latest reference exchange rates for `base` (3-letter ISO 4217 code).

**Response `200 OK`**:
```json
{
  "base": "BRL",
  "quoteTimestamp": "2026-12-01T15:00:00Z",
  "ingestedAtUtc": "2026-12-01T15:05:12Z",
  "provider": "ECB/Frankfurter",
  "updateFrequency": "daily",
  "isStale": false,
  "rates": {
    "EUR": "0.172410",
    "JPY": "27.845000",
    "USD": "0.185400"
  }
}
```

---

### 3. `GET /api/v1/rates/history?base=USD&quote=BRL&from=2026-11-01&to=2026-12-01&page=1&pageSize=30`
Returns paginated historical reference rates (`max pageSize = 365`, `max window = 5 years`).

**Response `200 OK`**:
```json
{
  "base": "USD",
  "quote": "BRL",
  "provider": "ECB/Frankfurter",
  "granularity": "daily",
  "page": 1,
  "pageSize": 30,
  "totalItems": 21,
  "points": [
    { "referenceDate": "2026-12-01", "rate": "5.393743" }
  ]
}
```

---

### 4. `POST /api/v1/convert`
Executes authoritative monetary conversion (direct, inverse, or triangulated cross-rate) with ISO 4217 `minorUnits` rounding applied only at the final monetary output.

**Request**:
```json
{
  "from": "BRL",
  "to": "USD",
  "amount": "100.00"
}
```
*Constraints*: `0 < amount <= 1000000000000` (`10^12`).

**Response `200 OK`**:
```json
{
  "from": "BRL",
  "to": "USD",
  "amount": "100.00",
  "convertedAmount": "18.54",
  "rate": "0.185400",
  "minorUnits": 2,
  "roundingPolicy": "HalfEven",
  "quoteTimestamp": "2026-12-01T15:00:00Z",
  "provider": "ECB/Frankfurter",
  "isStale": false
}
```

---

### 5. `POST /api/v1/convert/batch`
Converts up to **25 items** in a single atomic request.

**Request**:
```json
{
  "items": [
    { "from": "BRL", "to": "USD", "amount": "100.00" },
    { "from": "USD", "to": "JPY", "amount": "50.00" }
  ]
}
```

---

### 6. `GET /api/v1/economics/indicators`
Lists official macroeconomic indicators ingested from open institutional sources (e.g., Banco Central do Brasil SGS: Selic `11`, Selic Meta `432`, IPCA `433`, CDI `12`, IGP-M `189`) with latest values, units (`% a.a.`, `% a.m.`), reference dates, and mandatory attribution.

---

### 7. `GET /api/v1/economics/history?code=BR_SELIC_TARGET&from=2025-01-01&to=2026-12-01&page=1&pageSize=60`
Returns paginated historical observations for a macroeconomic indicator (`max pageSize = 250`).

---

### 8. Operational Health Endpoints
- `GET /health/live`: `200 OK` when the ASP.NET Core process is responsive.
- `GET /health/ready`: `200 OK` when PostgreSQL schema connectivity passes (and reports degraded/healthy cache status without leaking connection details); `503 Service Unavailable` otherwise.

---

## Usage Policy & Anti-Redistribution Boundary

`/api/v1/*` is designed to power the public **Aurora FX web portal**, not as an unrestricted bulk redistribution proxy for third parties. CORS restricts browser origins to configured Aurora frontend domains, rate limiting throttles automated scraping, and sources whose licenses prohibit downstream API syndication are never exposed for bulk extraction.
