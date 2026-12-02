# Aurora FX 3.0 — Contratos da API HTTP (`/api/v1`)

Todos os endpoints retornam JSON UTF-8, respeitam rate limiting (`PublicApi`), CORS restrito e erros padronizados em `application/problem+json` (**RFC 9457**). Valores monetários e taxas decimais são serializados como strings decimais precisas para evitar perda de precisão IEEE 754.

---

## 1. Saúde e OpenAPI

- `GET /health/live` — liveness probe (`200 OK`).
- `GET /health/ready` — readiness probe validando PostgreSQL e Redis (`200 OK` / `503 Service Unavailable`).
- `GET /openapi/v1.json` — especificação OpenAPI 3 (ambiente `Development`).

## 2. Câmbio e Conversão

- `GET /api/v1/currencies` — catálogo ISO 4217 ativo (`minorUnits` inclusos, ex.: `JPY = 0`).
- `GET /api/v1/rates/latest?base=USD&symbols=BRL,EUR` — últimas cotações com timestamp, provedor e flag `isStale`.
- `GET /api/v1/rates/history?base=USD&quote=BRL&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&pageSize=30` — série histórica paginada com proveniência única.
- `POST /api/v1/convert` — conversão decimal autoritativa (`from`, `to`, `amount`), suportando resolução direta, inversa e cruzada via pivô.
- `POST /api/v1/convert/batch` — conversão simultânea multi-moedas (`items[]`, até 25 pares).

## 3. Macroeconomia (32 séries ativas)

- `GET /api/v1/economics/indicators` — últimas observações de **32 séries oficiais**:
  - **Brasil (11):** BCB SGS (9: Selic Meta, Selic Diária, CDI Diário, IPCA Mensal, IPCA 12m, INPC, IGP-M, Desocupação PNAD, PIB Anual) + IBGE SIDRA (2: PIB Trimestral QoQ e 4 Trimestres).
  - **Estados Unidos (14):** BEA NIPA (5: PIB Nominal e Real normalizados em `USD bilhões`, Crescimento PIB, PCE, Core PCE) + BLS v2 (6: CPI-U, Core CPI, Desemprego, Nonfarm Payrolls, PPI, Salário-Hora) + BIS (1: Taxa Básica Fed `WS_CBPOL:D.US`) + World Bank (2).
  - **Zona do Euro (7):** ECB Data Portal (2: DFR, MRO) + Eurostat (3: HICP `prc_hicp_minr:EA21`, Desemprego `une_rt_m:EA21`, PIB `namq_10_gdp:EA21`) + World Bank (2).
- `GET /api/v1/economics/history?code=BR_SELIC_TARGET&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&pageSize=60` — histórico paginado por indicador.

## 4. Commodities (18 séries ativas)

- `GET /api/v1/commodities` — últimas observações oficiais com identificação explícita de `currency` (`USD`, `INDEX`, `VOLUME`), `priceType` (`Spot`, `ReferenceIndex`, `MonthlyAverage`, `Inventory`) e `frequency`:
  - **EIA Open Data v2 (4):** WTI Spot, Brent Spot, Henry Hub Natural Gas, Estoques Comerciais EUA (`WCESTUS1`).
  - **BCB/SGS IC-Br (4):** Total, Agropecuária, Metais, Energia — estritamente em `pts (Base Dez/2005=100, cesta em BRL)`.
  - **World Bank Pink Sheet (10):** Ouro, Prata, Cobre, Minério de Ferro, Café Arábica, Soja, Milho, Trigo HRW, Açúcar, Algodão.
- `GET /api/v1/commodities/history?code=EIA_BRENT_SPOT&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&pageSize=60` — série histórica paginada com detecção de lacunas internas (`hasInternalGaps`).

## 5. Calendário Econômico Internacional Oficial

- `GET /api/v1/calendar/events?from=YYYY-MM-DD&to=YYYY-MM-DD&country=US&category=Inflation&source=&scope=all&page=1&pageSize=50` — divulgações oficiais consolidadas de **6 fontes** (**IBGE**, **BCB Copom**, **U.S. BLS**, **U.S. BEA**, **Federal Reserve FOMC**, **ECB Governing Council**) com `scheduledAtUtc`, fuso horário original e filtros `country`, `category`, `source` e `scope` (`all`, `upcoming`, `past`).

## 6. Mercados, Fundamentos Corporativos, Busca e Governança

- `GET /api/v1/providers` — catálogo completo de governança separando `configurationState` e `healthStatus` operacional em tempo real, com timestamps de tentativa/sucesso e data da última observação válida.
- `GET /api/v1/assets/search?q=Petroleo&assetClass=&limit=25` — busca unificada insensível a acentos por nome, ticker, categoria ou `canonicalId` (`AssetIdentifier`).
- `GET /api/v1/markets/{category}` (`br-equities`, `global-equities`, `indices`, `crypto`) — cotações autorizadas (ex.: CoinGecko Demo para `crypto` em cache efêmero Redis sem persistência em PostgreSQL) ou resposta estruturada `isAvailable: false` com metadados de licença.
- `GET /api/v1/markets/{category}/{symbol}?from=YYYY-MM-DD&to=YYYY-MM-DD` — detalhe individual e histórico agregado 30D para criptoativos autorizados.
- `GET /api/v1/fundamentals/br?q=Petrobras&limit=25` — cadastro CVM de companhias abertas ativas deduplicado por `(CD_CVM, CNPJ_CIA)` preservando todos os mercados de negociação (`tradingMarkets`).
- `GET /api/v1/fundamentals/br/{cvmCode}` — demonstrações contábeis oficiais CVM (**DFP/ITR** consolidadas) com normalização de escala `ESCALA_MOEDA=MIL → BRL`, passivo exigível (`2.01 + 2.02`) e indicadores puramente contábeis (Margem Líquida, ROE, Passivo/Ativo).
- `GET /api/v1/fundamentals/us/{symbol}` — fundamentos contábeis XBRL oficiais da **SEC EDGAR** (`10-K` e `10-Q` com histórico anual).

## 7. Calculadoras Financeiras Decimais (6 módulos)

- `POST /api/v1/calculators/compound-interest` — juros compostos e aportes recorrentes com suporte a `contributionTiming` (`EndOfPeriod` / `BeginningOfPeriod`) e série de evolução em meses decorridos (`0..N`).
- `POST /api/v1/calculators/fixed-income` — renda fixa (`Prefixed`, `PostFixedCdi`, `InflationLinked`) com IR regressivo (Lei nº 11.033/2004), isento (`Exempt`) ou alíquota customizada e taxa de custódia anual.
- `POST /api/v1/calculators/compare-investments` — comparação lado a lado de 2 a 5 cenários (bruto vs. líquido).
- `POST /api/v1/calculators/inflation` — correção monetária e perda de poder de compra usando a série mensal oficial do IPCA (BCB SGS `433`).
- `POST /api/v1/calculators/real-return` — rentabilidade real pela equação exata de Fisher: $r_{\text{real}} = \frac{1+r_{\text{nom}}}{1+\pi} - 1$.
- `POST /api/v1/calculators/international-purchase` — custo total estimado de compra internacional (câmbio autoritativo + spread + tarifas + tributo configurável, padrão IOF `3,5%` conforme Decreto nº 12.499/2025).
