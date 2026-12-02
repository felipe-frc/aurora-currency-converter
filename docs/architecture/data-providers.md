# Aurora FX 3.0 — Financial Data Providers & Governance Policy

Este documento registra a matriz oficial de governança, licenciamento, atribuição, cotas, separação entre estado de configuração e saúde operacional (`ConfigurationState` vs. `HealthStatus`) dos **21 provedores** catalogados no **Aurora FX 3.0**.

> **Regra de Integridade**: nenhum módulo inventa cotações, variações, séries históricas ou expectativas de mercado. Provedores que exigem credencial não configurada ou licenciamento comercial para exibição pública permanecem explicitamente marcados como `CredentialRequired` ou `LicenseRestricted`.

---

## 1. Provedores Públicos Abertos (Sem Chave de API)

| Provedor | Slug | Domínio | Licença / Termos | Exibição Pública | Redistribuição | Atribuição Obrigatória | Cache / Persistência |
| --- | --- | --- | --- | :---: | :---: | --- | --- |
| **Frankfurter API v2 (BCE)** | `frankfurter-ecb` | Câmbio (FX) | MIT / ECB Reference Rates | Sim | Sim | `Reference rates via Frankfurter / European Central Bank` | PostgreSQL + Redis (15 min / diário) |
| **BCB — PTAX** | `bcb-ptax` | Câmbio BRL | ODbL 1.0 (Dados Abertos BCB) | Sim | Sim | `Fonte: Banco Central do Brasil — PTAX (Dados Abertos)` | PostgreSQL + Redis (15 min / diário) |
| **BCB — SGS** | `bcb-sgs` | Macroeconomia Brasil (9 séries) | ODbL 1.0 (Dados Abertos BCB) | Sim | Sim | `Fonte: Banco Central do Brasil — SGS (Dados Abertos / ODbL)` | PostgreSQL + Redis (6h) |
| **IBGE SIDRA** | `ibge-sidra` | Contas Nacionais Trimestrais (PIB BR QoQ / 4T) | Dados Abertos Governo Federal | Sim | Sim | `Fonte: IBGE — SIDRA (Contas Nacionais Trimestrais, Tabela 5932)` | PostgreSQL + Redis (6h / trimestral) |
| **ECB Data Portal** | `ecb-data` | Juros Oficiais Zona do Euro (DFR, MRO) | ECB Open Data (uso livre com atribuição) | Sim | Sim | `Source: European Central Bank (ECB Data Portal)` | PostgreSQL + Redis (6h) |
| **Eurostat** | `eurostat` | Macroeconomia Zona do Euro (HICP `prc_hicp_minr`, Desemprego `une_rt_m`, PIB `namq_10_gdp` — `EA21`) | CC BY 4.0 (Eurostat Reuse Policy) | Sim | Sim | `Source: Eurostat (European Union, CC BY 4.0)` | PostgreSQL + Redis (6h) |
| **BIS Data Portal** | `bis-data` | Taxa Básica de Política Monetária EUA (`WS_CBPOL:D.US`) | BIS Open Data Terms (uso público com atribuição) | Sim | Sim | `Source: Bank for International Settlements (BIS Data Portal)` | PostgreSQL + Redis (6h) |
| **World Bank Open Data v2** | `world-bank` | Macroeconomia Estrutural (EUA/UE) | CC BY 4.0 | Sim | Sim | `Source: World Bank Open Data (CC BY 4.0)` | PostgreSQL + Redis (6h / anual) |
| **BCB — SGS IC-Br** | `bcb-icbr` | Commodities (Índices Oficiais Mensais em `pts`) | ODbL 1.0 (Dados Abertos BCB) | Sim | Sim | `Fonte: Banco Central do Brasil — Índice de Commodities Brasil (IC-Br)` | PostgreSQL + Redis (6h / mensal) |
| **World Bank Pink Sheet** | `world-bank-pink-sheet` | Commodities Globais (10 séries mensais: Ouro, Prata, Cobre, Minério de Ferro, Café, Soja, Milho, Trigo, Açúcar, Algodão) | CC BY 4.0 | Sim | Sim | `Source: World Bank Commodity Markets Outlook (Pink Sheet, CC BY 4.0)` | PostgreSQL + Redis (12h / mensal) |
| **IBGE Serviço de Dados** | `ibge-calendar` | Calendário Macroeconômico Oficial (BR) | Dados Abertos Governo Federal (Decreto nº 8.777/2016) | Sim | Sim | `Fonte: IBGE — Serviço de Dados (Calendário Oficial)` | PostgreSQL + Redis (2h) |
| **Calendário Internacional Oficial** | `international-calendar` | Calendário Macro Oficial (BCB Copom, BEA `.ics`, BLS `.ics`, Fed FOMC, BCE Governing Council) | Domínio Público / Dados Abertos Oficiais | Sim | Sim | `Fontes Oficiais: BCB Copom, U.S. BEA, U.S. BLS, Federal Reserve (FOMC) e BCE` | PostgreSQL + Redis (2h) |
| **CVM Dados Abertos** | `cvm-open-data` | Companhias Abertas BR (Cadastro deduplicado + DFP/ITR contábil oficial) | Dados Abertos Governo Federal | Sim | Sim | `Fonte: CVM — Portal de Dados Abertos (Cadastro, DFP e ITR)` | Redis (cache de leitura) |
| **SEC EDGAR** | `sec-edgar` | Fundamentos Contábeis EUA (XBRL CompanyFacts `10-K`/`10-Q`) | Domínio Público (U.S. SEC; User-Agent institucional obrigatório) | Sim | Sim | `Source: U.S. Securities and Exchange Commission (SEC EDGAR)` | Redis (cache de leitura) |

---

## 2. Provedores Gratuitos com Chave Registrada (Secret Store Local via Windows DPAPI / Env Vars)

| Provedor | Slug | Domínio | Licença / Termos | Exibição Pública | Redistribuição / Persistência | Variáveis de Configuração |
| --- | --- | --- | --- | :---: | :---: | --- |
| **U.S. EIA Open Data v2** | `eia` | Commodities de Energia (WTI, Brent, Henry Hub, Estoques Comerciais `WCESTUS1`) | Domínio público (Governo dos EUA), gratuito com chave registrada; 3 clients HTTP isolados por rota | Sim | Sim (PostgreSQL + Redis) | `Providers__Eia__Enabled`, `Providers__Eia__ApiKey` |
| **U.S. BLS Public Data API v2** | `bls-v2` | Macroeconomia EUA (CPI-U, Core CPI, Desemprego, Payrolls, PPI, Salário-Hora) | Domínio público (Governo dos EUA), gratuito com chave registrada | Sim | Sim (PostgreSQL + Redis) | `Providers__Bls__Enabled`, `Providers__Bls__ApiKey` |
| **U.S. BEA NIPA API** | `bea` | Contas Nacionais EUA (PIB Nominal/Real normalizados de `UNIT_MULT=6`, Crescimento PIB, PCE, Core PCE) | Domínio público (Governo dos EUA), gratuito com chave registrada | Sim | Sim (PostgreSQL + Redis) | `Providers__Bea__Enabled`, `Providers__Bea__ApiKey` |
| **CoinGecko Demo API** | `coingecko` | Criptoativos (15 principais moedas + histórico agregado 30D) | CoinGecko Demo Plan (gratuito, atribuição obrigatória com link `https://www.coingecko.com/en/api`, orçamento `<= 9.000/10.000` créditos/mês) | Sim | **Não** — estritamente cache efêmero em Redis (`<= 10 min`), **0 linhas** no PostgreSQL e exportação CSV bloqueada | `Providers__CoinGecko__Enabled`, `Providers__CoinGecko__ApiKey` |

---

## 3. Provedores Restritos por Licença Comercial & Widgets Embutidos

| Provedor / Componente | Slug | Domínio | Estado | Restrição Real |
| --- | --- | --- | :---: | --- |
| **brapi.dev** | `brapi` | Cotações de Ações B3 (API própria) | `LicenseRestricted` | Plano gratuito proíbe redistribuição/exibição pública em portal de produção; exige licença comercial + B3. |
| **Alpha Vantage** | `alpha-vantage` | Cotações de Ações Internacionais (API própria) | `LicenseRestricted` | EULA do plano gratuito proíbe exibição pública para terceiros; exige licença Nasdaq/FINRA. |
| **Índices Oficiais (API própria)** | `market-indices-licensed` | Índices de Mercado (API própria) | `LicenseRestricted` | Sem fonte gratuita legalmente autorizada para ingestão/redistribuição via API de IBOV, S&P 500, Dow Jones e Nasdaq. |
| **TradingView Widgets (Somente Exibição)** | *(front-end embed)* | Gráficos e painéis de Ações BR, Globais, Índices (EUA/Europa/Ásia) e Cripto | Ativo *(display-only)* | Embutidos conforme Termos do TradingView, sem scraping, sem persistência e com aviso explícito de que índices usam CFDs/proxies indicativos (`FOREXCOM`/`OANDA`) e ações podem apresentar atraso de bolsa. |

---

## 4. Governança em Tempo de Execução e Validação

- `GET /api/v1/providers` expõe tanto `configurationState` (`Enabled`, `CredentialRequired`, `LicenseRestricted`, `Disabled`) quanto `healthStatus` real (`Operational`, `PartiallyOperational`, `TemporarilyUnavailable`, `StaleData`, `RateLimitReached`, `NotYetValidated`), `lastAttemptAtUtc`, `lastSuccessAtUtc`, `lastValidObservationDate` e `freshnessState`.
- A validação ponta a ponta de todas as séries está registrada em [financial-validation-matrix.md](./financial-validation-matrix.md).
