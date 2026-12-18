# Meridian (Aurora FX 3.0) — Contratos da API HTTP (`/api/v1`)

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
- `GET /api/v1/markets/{category}` (`br-equities`, `global-equities`, `indices`, `crypto`) — para `crypto`, retorna os 11 criptoativos autorizados via **Coin Metrics Community API** (`CC BY-NC 4.0`, frequência `daily`, `PriceUSD`, `volume_reported_spot_usd_1d`, `CapMrktCurUSD` quando disponível e variação diária entre fechamentos consecutivos), cacheados em Redis (60 min) e persistidos em PostgreSQL (`market_asset_snapshots`). Categorias restritas (`br-equities`, `global-equities`, `indices`) retornam `isAvailable: false` com metadados de licença; `CoinGecko Demo` permanece bloqueado e nunca exposto.
- `GET /api/v1/markets/{category}/{symbol}?from=YYYY-MM-DD&to=YYYY-MM-DD` — para `crypto`, retorna cotação reutilizada do cache de categoria (zero chamadas redundantes) + série histórica diária real da Coin Metrics (suportando janelas de `30D`, `90D` e `365D`, cache Redis de 6h, sem preenchimento artificial de lacunas).
- `GET /api/v1/fundamentals/br?q=Petrobras&limit=25` — cadastro CVM de companhias abertas ativas deduplicado por `(CD_CVM, CNPJ_CIA)` preservando todos os mercados de negociação (`tradingMarkets`).
- `GET /api/v1/fundamentals/br/{cvmCode}` — demonstrações contábeis oficiais CVM (**DFP/ITR** consolidadas) com normalização de escala `ESCALA_MOEDA=MIL → BRL`, passivo exigível (`2.01 + 2.02`) e indicadores puramente contábeis (Margem Líquida, ROE, Passivo/Ativo).
- `GET /api/v1/fundamentals/us/{symbol}` — fundamentos contábeis XBRL oficiais da **SEC EDGAR** (`10-K` e `10-Q` com histórico anual).

## 7. Calculadoras Financeiras Decimais (6 módulos)

- `POST /api/v1/calculators/compound-interest` — juros compostos e aportes recorrentes com suporte a `contributionTiming` (`EndOfPeriod` / `BeginningOfPeriod`) e série de evolução em meses decorridos (`0..N`).
- `POST /api/v1/calculators/fixed-income` — renda fixa (`Prefixed`, `PostFixedCdi`, `InflationLinked`), datas efetivas e liquidação individual de lotes; contrato detalhado abaixo.
- `POST /api/v1/calculators/compare-investments` — comparação lado a lado de 2 a 5 cenários (bruto vs. líquido).
- `POST /api/v1/calculators/inflation` — correção monetária e perda de poder de compra usando a série mensal oficial do IPCA (BCB SGS `433`).
- `POST /api/v1/calculators/real-return` — rentabilidade real pela equação exata de Fisher: $r_{\text{real}} = \frac{1+r_{\text{nom}}}{1+\pi} - 1$.
- `POST /api/v1/calculators/international-purchase` — custo total estimado de compra internacional (câmbio autoritativo + spread + tarifas + tributo configurável, padrão IOF `3,5%` conforme Decreto nº 12.499/2025).


## 8. Datas, lotes e precisão da renda fixa (revisão 2026-12-03)

`fixed-income` e cada cenário de `compare-investments` usam o mesmo contrato:

- `startDate`/`redemptionDate`: ISO `YYYY-MM-DD`, datas de liquidação. Sem `startDate`, a aplicação usa a data corrente de São Paulo e devolve a data efetiva. Sem resgate, usa `startDate.AddMonths(months)`. Resgate explícito deve estar dentro desse horizonte.
- `contributionTiming`: `EndOfPeriod` (padrão) ou `BeginningOfPeriod`; aniversários calculados sempre a partir da data inicial, limitados ao último dia do mês.
- `contributions`: lista opcional de `{date, amount}` para aportes efetivos; substitui a agenda mensal e exige `monthlyContribution = 0`. Máximo de 1.200 entradas, cada uma dentro da janela, com precisão monetária da moeda.
- `instrument`: `Custom` (padrão), `Cdb`, `Lci`, `Lca`, `Treasury`. Instrumentos brasileiros exigem BRL. CDB/Tesouro exigem IR regressivo e IOF; LCI/LCA exigem isenção para pessoa física residente. A simulação não verifica carência contratual ou liquidez.
- `applyIof`: `true` por padrão; desligamento somente em hipótese genérica customizada. Isenção implica IOF zero no modelo.
- `ratePercent` é taxa efetiva anual prefixada, percentual do CDI ou spread real, conforme `productType`; taxas nominais não são aceitas como se fossem efetivas.

A resposta substitui `approximateDays` por `calendarDays` reais; acrescenta `startDate`, `redemptionDate`, `estimatedIof` e `lots[]`. Cada lote contém data, dias corridos, principal, juros brutos, taxas, base tributável, alíquota, IR, IOF, juros líquidos assinados e saldo líquido. `appliedTaxRatePercent` é média ponderada pelas bases tributáveis. Não representa uma alíquota única sobre todos os aportes. Todos os valores decimais continuam como strings.

Juros usam projeção constante ACT/365F; CDI é convertido em taxa diária equivalente em base 252, multiplicado pelo percentual contratado e recomposto em 252 dias antes da projeção de calendário. Essa aproximação não reproduz o calendário de feriados nem a variação diária efetiva do CDI. Inflação e spread real são compostos multiplicativamente. Taxa de custódia/administrativa informada incide proporcionalmente sobre saldo bruto diário de abertura, paga no resgate, sem dedução da base do IR; não modela a isenção especial do Tesouro Selic ou produtos com cupons. Não existe promessa de retorno real ou precisão contratual para todos os títulos.

Liquidação e retenção são arredondadas por lote para os minor units ISO 4217, `ToEven`. A acumulação usa `decimal`; raízes são resolvidas por bisseção decimal com largura máxima `1e-26`, sem `double`. O gráfico mostra resgate líquido hipotético em cada aniversário e coincide com o total final. Último ponto pode ser um mês parcial. Perdas por taxas são preservadas em `netInterest` e no gráfico. Taxas que esgotam o saldo são rejeitadas, sem retornar zero artificialmente. Comparações exigem fluxos, moedas e datas iguais e rótulos distintos.

A correção IPCA exige todos os meses inclusivos entre início/fim, normalizados para o primeiro dia. Meses ausentes ou ainda não publicados retornam `400 incomplete_inflation_coverage`; não são substituídos por estimativas. A interface sugere a última observação publicada obtida do backend.

`WB_IRON_ORE` é `IRON_ORE`, média mensal de finos CFR China 62% Fe, unidade `USD/dmt`, escala 1. Histórico antigo anterior à especificação atual não é convertido para essa unidade. CSV e gráficos recebem a unidade do mesmo contrato.


## Observatório global (Etapa 05)

Todos os endpoints abaixo são GET, públicos, somente leitura, sujeitos ao rate limiter, CORS e compressão existentes. Nenhum deles consulta provedores externos.

| Endpoint | Retorno / cache |
|---|---|
| `/api/v1/observatory/geography` | FeatureCollection Natural Earth, catálogo de economias e centros; `Cache-Control: public,max-age=86400` |
| `/api/v1/observatory/snapshot?indicator=gdp` | Uma camada: definição, oito camadas habilitadas, valores por ISO3, cobertura, mínimo/máximo e intervalo real das referências; Redis 60s |
| `/api/v1/observatory/countries/BRA?tab=overview` | País, definições/observações da aba, histórico PIB quando aplicável, centros e FX na aba markets; Redis 15min |

Camadas: `gdp`, `gdpPerCapita`, `growth`, `inflation`, `policyRate`, `unemployment`, `fdiIn`, `reserves`. O snapshot também aceita `population` (`SP.POP.TOTL`, estimativas anuais em pessoas) para a distribuição regional, sem adicioná-lo às oito camadas do globo. Abas: `overview`, `markets`, `flows`. Identificadores arbitrários e demais indicadores que não são camadas retornam 400. Valores financeiros são strings, inclusive negativos e zero; ausência é chave ausente no snapshot e `null` no painel. Valores incluem unidade, frequência, período, referência, sincronização, provedor, série, fonte, licença, metodologia, natureza econômica, status original e flags de antiguidade.

Ranking e distribuição usam a coorte anual de maior cobertura entre as últimas observações válidas; empates favorecem o ano mais recente. Globo e painéis mostram a última observação individual, podendo ter períodos distintos. A distribuição soma somente economias do catálogo, da mesma série, unidade, frequência e natureza; exclui agregados da fonte e informa cobertura e exclusões. Seu total representa a amostra, sem extrapolação mundial.

O histórico mantém apenas observações reais. O FX indica moeda por USD, data diária de referência e histórico mensal, sem alegação de tempo real. `bilateralStatus` informa a ausência de conjunto bilateral autorizado. Seleção e troca de aba usam AbortSignal e chaves distintas; a resposta de outro país nunca é reutilizada como se fosse do país atual.

A ingestão diária participa das advisory transaction leases PostgreSQL já existentes, inclusive cooldown e upsert idempotente. Falha de atualização preserva observações anteriores. A janela diária usa os timestamps persistidos, enquanto o cache do painel tem consistência eventual de até 15min. Filtros por prefixo/país e seleção agrupada do último registro são executados no banco em uma consulta, sem N+1 por país. O frontend não recebe valores dos widgets TradingView nos contratos próprios.
