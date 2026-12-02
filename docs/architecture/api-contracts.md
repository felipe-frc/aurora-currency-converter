# Aurora FX 3.0 — Contratos da API HTTP (`/api/v1`)

Todos os endpoints retornam JSON UTF-8, respeitam rate limiting (`PublicApi`), CORS restrito e erros padronizados em `application/problem+json` (**RFC 9457**). Valores monetários e taxas decimais são serializados como strings decimais precisas para evitar perda de precisão IEEE 754.

---

## 1. Saúde e OpenAPI

- `GET /health/live` — liveness probe (`200 OK`).
- `GET /health/ready` — readiness probe validando PostgreSQL e Redis (`200 OK` / `503 Service Unavailable`).
- `GET /openapi/v1.json` — especificação OpenAPI 3 (ambiente `Development`).

## 2. Câmbio e Conversão (Preservados da Etapa 02)

- `GET /api/v1/currencies` — catálogo ISO 4217 ativo.
- `GET /api/v1/rates/latest?base=USD&symbols=BRL,EUR` — últimas cotações com timestamp, provedor e flag `isStale`.
- `GET /api/v1/rates/history?base=USD&quote=BRL&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&pageSize=30` — série histórica paginada com proveniência única.
- `POST /api/v1/convert` — conversão decimal autoritativa (`from`, `to`, `amount`).
- `POST /api/v1/convert/batch` — conversão simultânea multi-moedas (`items[]`).

## 3. Macroeconomia (Expandido na Etapa 03)

- `GET /api/v1/economics/indicators` — últimas observações de 9 séries brasileiras (BCB SGS: Selic Meta, Selic Diária, CDI, IPCA Mensal, IPCA 12m, INPC, IGP-M, Desocupação PNAD, PIB Anual) + 5 séries internacionais (World Bank CC BY 4.0: CPI/PIB/Desemprego EUA e Zona do Euro).
- `GET /api/v1/economics/history?code=BR_SELIC_TARGET&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&pageSize=60` — histórico paginado por indicador.

## 4. Commodities (Novo na Etapa 03)

- `GET /api/v1/commodities` — últimas observações oficiais (BCB IC-Br Total, Agropecuária, Metais, Energia + EIA quando habilitado), identificando explicitamente `priceType` (`ReferenceIndex` vs. `Spot`) e `frequency`.
- `GET /api/v1/commodities/history?code=ICBR_TOTAL&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&pageSize=60` — série histórica paginada com detecção de lacunas internas (`hasInternalGaps`).

## 5. Calendário Econômico Oficial (Novo na Etapa 03)

- `GET /api/v1/calendar/events?from=YYYY-MM-DD&to=YYYY-MM-DD&country=BR&category=Inflation&page=1&pageSize=50` — divulgações oficiais do IBGE Serviço de Dados com `scheduledAtUtc` e fuso horário original (`America/Sao_Paulo`).

## 6. Mercados, Busca Global e Governança (Novo na Etapa 03)

- `GET /api/v1/providers` — catálogo completo de governança, licenciamento e estado operacional de cada provedor.
- `GET /api/v1/assets/search?q=USD&assetClass=&limit=25` — busca unificada por nome, ticker, categoria ou `canonicalId` (`AssetIdentifier`).
- `GET /api/v1/markets/{category}` (`br-equities`, `global-equities`, `indices`, `crypto`) — cotações quando o provedor autorizado está habilitado, ou resposta estruturada `isAvailable: false` com `unavailabilityReason` e metadados de licença.
- `GET /api/v1/markets/{category}/{symbol}?from=YYYY-MM-DD&to=YYYY-MM-DD` — detalhe individual e histórico OHLC quando disponível.

## 7. Calculadoras Financeiras Decimais (Novo na Etapa 03)

- `POST /api/v1/calculators/compound-interest` — juros compostos e aportes recorrentes com evolução mês a mês.
- `POST /api/v1/calculators/fixed-income` — renda fixa (Prefixado, Pós-fixado CDI, IPCA+) com IR regressivo (Lei 11.033/2004), isento ou alíquota customizada e taxa de custódia.
- `POST /api/v1/calculators/compare-investments` — comparação lado a lado de 2 a 5 cenários (bruto vs. líquido).
- `POST /api/v1/calculators/inflation` — correção monetária e poder de compra usando a série oficial mensal do IPCA (BCB SGS).
- `POST /api/v1/calculators/real-return` — rentabilidade real pela equação exata de Fisher.
- `POST /api/v1/calculators/international-purchase` — custo total estimado de compra internacional (câmbio autoritativo + spread + tarifas + tributo configurável).
