# Aurora FX 3.0 — Financial Data Providers & Licensing Catalog

Every external data source is evaluated against technical capabilities, credential requirements, rate limits, storage rights, public display rights, redistribution restrictions, and attribution obligations before integration.

---

## 1. Approved & Keyless Open Institutional Sources (Initial Vertical Scope)

| Provider | Domain Coverage | Update Cadence | Auth / Cost | Limits & Technical Rules | License & Rights | Attribution Requirement |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Frankfurter API v2** (`https://api.frankfurter.dev/v2`) | Global fiat FX reference rates & historical series (ECB & central banks) | Daily (~16:00 CET business days) | None / Free | Fair-use throttling (HTTP 429 on abuse); cache responses; self-hostable via `lineofflight/frankfurter` | MIT (software) + ECB / central bank reference data disclaimers; public display & historical storage permitted | Credit **Frankfurter / European Central Bank reference rates** |
| **Banco Central do Brasil — SGS** (`https://api.bcb.gov.br/dados/serie/bcdata.sgs.{id}/dados`) | Brazilian macroeconomic series (Selic `11`/`432`, IPCA `433`, CDI `12`, IGP-M `189`) | Daily or Monthly (per series methodology) | None / Free | Max **10-year date window** (`dataInicial` / `dataFinal` in `dd/MM/yyyy`) on daily series (`HTTP 406` if unbounded) | **ODbL** (Open Data Commons Open Database License); storage & public display permitted | Mandatory credit: **Fonte: Banco Central do Brasil (Dados Abertos)** |
| **Banco Central do Brasil — Olinda PTAX** (`https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata`) | Official Brazilian closing/bulletin FX rates (`BRL` pairs) | Intraday bulletins & daily PTAX closing (business days, `America/Sao_Paulo`) | None / Free | OData query parameters (`MM-DD-YYYY`); cache daily closing snapshots | **ODbL**; storage & public display permitted | Mandatory credit: **Fonte: Banco Central do Brasil — PTAX** |

---

## 2. Transitional Frontend Provider

| Provider | Role | Status & Transition Plan |
| :--- | :--- | :--- |
| **ExchangeRate-API Open Access** (`https://api.exchangerate-api.com/v4/latest`) | Transitional standalone client fallback while Aurora FX backend is not yet deployed to cloud production | Used **only** when `VITE_PLATFORM_API_URL` is unset so the live Vercel deployment remains functional. Once Aurora FX API is deployed, `VITE_PLATFORM_API_URL` switches the frontend to authoritative `/api/v1/convert` backed by Frankfurter/PTAX with **zero silent fallback**. |

---

## 3. Conditionally Eligible / Deferred Providers (Pending Credentials or Licensing)

Per engineering policy, Aurora FX **never exposes simulated market quotes or unauthorized scrapers** for asset classes awaiting credentials or commercial licensing:

| Candidate | Asset Class | Finding from Official Documentation | Status & Condition to Enable |
| :--- | :--- | :--- | :--- |
| **CoinGecko Demo API** (`https://api.coingecko.com/api/v3`) | Cryptocurrencies | Keyless tier is throttled to ~5 req/min per shared IP; free Demo plan (10,000 calls/month) requires `x-cg-demo-api-key`, **mandatory logo + hyperlink attribution**, and **prohibits raw API redistribution** | **Deferred until Etapa 03 / API key provisioning**: owner provides `COINGECKO_DEMO_API_KEY` via secret store and UI displays mandatory CoinGecko attribution badge |
| **brapi** (`https://brapi.dev`) | Brazilian Equities & Indices (B3) | Keyless access only covers 4 test tickers (`PETR4`, `MGLU3`, `VALE3`, `ITUB4`); free plan is capped at 1,000 req/month (1 ticker/req, ~30m delay) and **strictly prohibits redistribution / wrapper proxy APIs** | **Deferred / Restricted**: requires `BRAPI_TOKEN` + legal confirmation that cached portal views comply with brapi non-proxy terms, or selection of an official B3/licensed market data vendor |
| **International Equities, Global Indices & Commodities** (e.g., Twelve Data, Finnhub, Polygon, FRED) | US/Global Equities, Indices, Commodities | All legitimate REST providers require registered API keys and impose strict display/redistribution tiers on exchange-licensed market data | **Deferred**: unified domain contracts (`AssetClass`, `AssetIdentifier`, `MarketQuote`) are modeled in `Aurora.Domain`, while HTTP endpoints remain unpublished until an authorized provider key and license are provisioned |
