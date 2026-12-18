# Meridian (Aurora FX 3.0) — Matriz Permanente de Validação Financeira

Este documento registra evidências técnicas internas da Etapa 03. As observações das tabelas são amostras com data de referência, não cotações em tempo real nem certificação financeira/jurídica. A revisão de 2026-12-03 substitui as aprovações anteriores de renda fixa e CoinGecko; o escopo programático de criptoativos foi posteriormente resolvido na mesma data via **Coin Metrics Community API (`CC BY-NC 4.0`)**, conforme registrado na seção 3 abaixo e em [data-providers.md](./data-providers.md).

- **Data da revisão local (Docker Compose real):** `2026-12-03`
- **Integridade verificada:** amostras oficiais, testes automatizados e fluxos reais abaixo; ausência de defeitos não é afirmada universalmente. Mocks só validam contratos de teste, não a disponibilidade externa.
- **Regras de exibição:** valores monetários formatados via `Intl.NumberFormat` (`pt-BR` / `en-US`), índices de referência (`IC-Br`) exibidos estritamente em `pts` (nunca `BRL`), taxas diárias (Selic/CDI) preservando 6 casas decimais, PIB dos EUA normalizado de `UNIT_MULT=6` (milhões) para `USD bilhões` (exibido em trilhões + bilhões).

---

## 1. Commodities (18 séries ativas — 3 provedores oficiais)

| Código Interno | ID Oficial | Provedor | Endpoint | Unidade Original | Escala Original | Transformação Aplicada | Unidade Normalizada | Valor Original | Valor Backend | Valor Frontend (`pt-BR`) | Data de Referência | Resultado |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | ---: | ---: | :--- | :---: | :---: |
| `EIA_WTI_SPOT` | `PET.RWTC.D` | EIA Open Data v2 | `petroleum/pri/spt/data` (`series=RWTC`, `desc`) | `$/BBL` | `1` | Nenhuma (1:1 decimal) | `USD/barril` (`Spot`) | `86.72` | `86.72` | `US$ 86,72 /barril` | `2026-12-01` | APROVADO |
| `EIA_BRENT_SPOT` | `PET.RBRTE.D` | EIA Open Data v2 | `petroleum/pri/spt/data` (`series=RBRTE`, `desc`) | `$/BBL` | `1` | Nenhuma (1:1 decimal) | `USD/barril` (`Spot`) | `91.80` | `91.8` | `US$ 91,80 /barril` | `2026-11-24` | APROVADO |
| `EIA_HENRY_HUB_GAS` | `NG.RNGWHHD.D` | EIA Open Data v2 | `natural-gas/pri/fut/data` (`series=RNGWHHD`, `desc`) | `$/MMBTU` | `1` | Nenhuma (1:1 decimal) | `USD/MMBtu` (`Spot`) | `3.30` | `3.3` | `US$ 3,30 /MMBtu` | `2026-11-24` | APROVADO |
| `EIA_US_CRUDE_STOCKS` | `PET.WCESTUS1.W` | EIA Open Data v2 | `petroleum/stoc/wstk/data` (`series=WCESTUS1`, ex-SPR, `desc`) | `MBBL` (mil barris) | `10^3 bbl` | Semântica de volume (`Currency=VOLUME`, `Inventory`) | `mil barris` (`Inventory`) | `422194` | `422194` | `422.194 mil barris` | `2026-11-27` | APROVADO |
| `ICBR_TOTAL` | `BCB SGS 27574` | BCB/SGS IC-Br | `dados/serie/bcdata.sgs.27574/dados` | Índice (Dez/2005=100) | Base 100 | Correção de moeda: `Currency=INDEX`, `ReferenceIndex` | `pts (Base Dez/2005=100, cesta em BRL)` | `460.62` | `460.62` | `460,62 pts` | `2026-10-01` | APROVADO |
| `ICBR_AGRO` | `BCB SGS 27575` | BCB/SGS IC-Br | `dados/serie/bcdata.sgs.27575/dados` | Índice (Dez/2005=100) | Base 100 | Correção de moeda: `Currency=INDEX`, `ReferenceIndex` | `pts (Base Dez/2005=100, cesta em BRL)` | `452.44` | `452.44` | `452,44 pts` | `2026-10-01` | APROVADO |
| `ICBR_METAL` | `BCB SGS 27576` | BCB/SGS IC-Br | `dados/serie/bcdata.sgs.27576/dados` | Índice (Dez/2005=100) | Base 100 | Correção de moeda: `Currency=INDEX`, `ReferenceIndex` | `pts (Base Dez/2005=100, cesta em BRL)` | `710.33` | `710.33` | `710,33 pts` | `2026-10-01` | APROVADO |
| `ICBR_ENERGY` | `BCB SGS 27577` | BCB/SGS IC-Br | `dados/serie/bcdata.sgs.27577/dados` | Índice (Dez/2005=100) | Base 100 | Correção de moeda: `Currency=INDEX`, `ReferenceIndex` | `pts (Base Dez/2005=100, cesta em BRL)` | `230.29` | `230.29` | `230,29 pts` | `2026-10-01` | APROVADO |
| `WB_GOLD` | `GOLD` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` (Monthly Prices) | `$/troy oz` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/onça troy` | `3821` | `3821` | `US$ 3.821,00 /onça troy` | `2026-11-01` | APROVADO |
| `WB_SILVER` | `SILVER` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/troy oz` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/onça troy` | `47.4` | `47.4` | `US$ 47,40 /onça troy` | `2026-11-01` | APROVADO |
| `WB_COPPER` | `COPPER` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/mt` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/tonelada métrica` | `13109` | `13109` | `US$ 13.109,00 /t` | `2026-11-01` | APROVADO |
| `WB_IRON_ORE` | `IRON_ORE` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/dmt` | `1` | Extração OOXML nativa, escala preservada, `MonthlyAverage` | `USD/dmt` | `90.6` | `90.6` | `US$ 90,60 /dmt` | `2026-11-01` | APROVADO |
| `WB_COFFEE_ARABICA` | `COFFEE_ARABIC` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/kg` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/kg` | `7.05` | `7.05` | `US$ 7,05 /kg` | `2026-11-01` | APROVADO |
| `WB_SOYBEANS` | `SOYBEANS` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/mt` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/tonelada métrica` | `508` | `508` | `US$ 508,00 /t` | `2026-11-01` | APROVADO |
| `WB_MAIZE` | `MAIZE` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/mt` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/tonelada métrica` | `211.8` | `211.8` | `US$ 211,80 /t` | `2026-11-01` | APROVADO |
| `WB_WHEAT_HRW` | `WHEAT_US_HRW` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/mt` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/tonelada métrica` | `281` | `281` | `US$ 281,00 /t` | `2026-11-01` | APROVADO |
| `WB_SUGAR_WORLD` | `SUGAR_WLD` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/kg` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/kg` | `0.39` | `0.39` | `US$ 0,39 /kg` | `2026-11-01` | APROVADO |
| `WB_COTTON` | `COTTON_A_INDX` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/kg` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/kg` | `1.99` | `1.99` | `US$ 1,99 /kg` | `2026-11-01` | APROVADO |

---

## 2. Macroeconomia (32 séries ativas — 8 provedores oficiais)

| Código Interno | ID Oficial | País | Provedor | Endpoint | Unidade Original | Escala Original | Transformação Aplicada | Unidade Normalizada | Valor Original | Valor Backend | Valor Frontend (`pt-BR`) | Data de Referência | Resultado |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- | ---: | ---: | :--- | :---: | :---: |
| `BR_SELIC_TARGET` | `432` | BR | BCB/SGS | `bcdata.sgs.432/dados` | `% a.a.` | `1` | Nenhuma | `% a.a.` | `13.75` | `13.75` | `13,75 % a.a.` | `2026-12-02` | APROVADO |
| `BR_SELIC_DAILY` | `11` | BR | BCB/SGS | `bcdata.sgs.11/dados` | `% a.d.` | `1` | Preservação de 6 casas decimais | `% a.d.` | `0.050788` | `0.050788` | `0,050788 % a.d.` | `2026-12-02` | APROVADO |
| `BR_CDI_DAILY` | `12` | BR | BCB/SGS | `bcdata.sgs.12/dados` | `% a.d.` | `1` | Preservação de 6 casas decimais | `% a.d.` | `0.050788` | `0.050788` | `0,050788 % a.d.` | `2026-12-01` | APROVADO |
| `BR_IPCA_MONTHLY` | `433` | BR | BCB/SGS | `bcdata.sgs.433/dados` | `% a.m.` | `1` | Nenhuma | `% a.m.` | `0.14` | `0.14` | `0,14 % a.m.` | `2026-10-01` | APROVADO |
| `BR_IPCA_12M` | `13522` | BR | BCB/SGS | `bcdata.sgs.13522/dados` | `% a.a.` | `1` | Nenhuma | `% a.a.` | `4.63` | `4.63` | `4,63 % a.a.` | `2026-10-01` | APROVADO |
| `BR_INPC_MONTHLY` | `188` | BR | BCB/SGS | `bcdata.sgs.188/dados` | `% a.m.` | `1` | Nenhuma | `% a.m.` | `0.22` | `0.22` | `0,22 % a.m.` | `2026-10-01` | APROVADO |
| `BR_IGPM_MONTHLY` | `189` | BR | BCB/SGS | `bcdata.sgs.189/dados` | `% a.m.` | `1` | Nenhuma | `% a.m.` | `1.24` | `1.24` | `1,24 % a.m.` | `2026-11-01` | APROVADO |
| `BR_UNEMPLOYMENT_PNAD` | `24369` | BR | BCB/SGS | `bcdata.sgs.24369/dados` | `%` | `1` | Nenhuma | `%` | `5.1` | `5.1` | `5,10 %` | `2026-10-01` | APROVADO |
| `BR_GDP_GROWTH_ANNUAL` | `7326` | BR | BCB/SGS | `bcdata.sgs.7326/dados` | `% a.a.` | `1` | Nenhuma | `% a.a.` | `2.29` | `2.29` | `2,29 % a.a.` | `2025-01-01` | APROVADO |
| `BR_IBGE_GDP_QOQ` | `SIDRA:5932:6564:90707` | BR | IBGE SIDRA | `apisidra.ibge.gov.br/values/t/5932/.../v/6564` | `% trimestral` | `1` | Mapeamento `YYYY0Q` → fim do trimestre | `% trimestral` | `-0.4` | `-0.4` | `-0,40 % trimestral` | `2026-09-30` | APROVADO |
| `BR_IBGE_GDP_4Q` | `SIDRA:5932:6562:90707` | BR | IBGE SIDRA | `apisidra.ibge.gov.br/values/t/5932/.../v/6562` | `% em 4 trim.` | `1` | Mapeamento `YYYY0Q` → fim do trimestre | `% em 4 trimestres` | `2.0` | `2` | `2,00 % em 4 trimestres` | `2026-09-30` | APROVADO |
| `US_BEA_GDP_NOMINAL` | `NIPA T10105 Line 1` | US | BEA API | `apps.bea.gov/api/data` (`DatasetName=NIPA`) | `USD milhões` | `UNIT_MULT=6` (`10^6`) | `value / 10^(9 - UNIT_MULT)` = `/ 1000` | `USD bilhões` | `33056203` | `33056.203` | `US$ 33,06 tri (33.056,2 bi USD)` | `2026-09-30` | APROVADO |
| `US_BEA_GDP_REAL` | `NIPA T10106 Line 1` | US | BEA API | `apps.bea.gov/api/data` (`DatasetName=NIPA`) | `USD milhões` | `UNIT_MULT=6` (`10^6`) | `value / 10^(9 - UNIT_MULT)` = `/ 1000` | `USD bilhões` | `24665201` | `24665.201` | `US$ 24,67 tri (24.665,2 bi USD)` | `2026-09-30` | APROVADO |
| `US_BEA_GDP_GROWTH_Q` | `NIPA T10101 Line 1` | US | BEA API | `apps.bea.gov/api/data` | `% anualizado` | `UNIT_MULT=0` | Nenhuma | `% anualizado` | `4.3` | `4.3` | `4,30 % anualizado` | `2026-09-30` | APROVADO |
| `US_BEA_PCE_INDEX` | `NIPA T20304 Line 1` | US | BEA API | `apps.bea.gov/api/data` | `Índice 2017=100` | `UNIT_MULT=0` | Nenhuma | `Índice (2017=100)` | `131.698` | `131.698` | `131,698` | `2026-09-30` | APROVADO |
| `US_BEA_CORE_PCE_INDEX` | `NIPA T20304 Line 25` | US | BEA API | `apps.bea.gov/api/data` | `Índice 2017=100` | `UNIT_MULT=0` | Nenhuma | `Índice (2017=100)` | `130.528` | `130.528` | `130,528` | `2026-09-30` | APROVADO |
| `US_BIS_POLICY_RATE` | `WS_CBPOL:D.US` | US | BIS Data Portal | `stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/D.US` | `% a.a.` | `1` | Parser SDMX-JSON v2 | `% a.a.` | `3.875` | `3.875` | `3,88 % a.a.` | `2026-11-24` | APROVADO |
| `US_BLS_CPI_U` | `CUSR0000SA0` | US | BLS API v2 | `api.bls.gov/publicAPI/v2/timeseries/data/` | `Índice 1982-84=100` | `1` | Nenhuma | `Índice (1982-84=100)` | `337.476` | `337.476` | `337,476` | `2026-10-01` | APROVADO |
| `US_BLS_CORE_CPI` | `CUSR0000SA0L1E` | US | BLS API v2 | `api.bls.gov/publicAPI/v2/timeseries/data/` | `Índice 1982-84=100` | `1` | Nenhuma | `Índice (1982-84=100)` | `339.9` | `339.9` | `339,9` | `2026-10-01` | APROVADO |
| `US_BLS_UNEMPLOYMENT` | `LNS14000000` | US | BLS API v2 | `api.bls.gov/publicAPI/v2/timeseries/data/` | `%` | `1` | Nenhuma | `%` | `4.1` | `4.1` | `4,10 %` | `2026-10-01` | APROVADO |
| `US_BLS_NONFARM_PAYROLLS` | `CES0000000001` | US | BLS API v2 | `api.bls.gov/publicAPI/v2/timeseries/data/` | `thousands` | `10^3` | Localização semântica `mil empregos` | `mil empregos` | `159293` | `159293` | `159.293 mil empregos` | `2026-10-01` | APROVADO |
| `US_BLS_PPI_FINAL` | `WPSFD4` | US | BLS API v2 | `api.bls.gov/publicAPI/v2/timeseries/data/` | `Índice Nov/2009=100` | `1` | Nenhuma | `Índice (Nov 2009=100)` | `160.254` | `160.254` | `160,254` | `2026-10-01` | APROVADO |
| `US_BLS_AVG_HOURLY_EARNINGS` | `CES0500000003` | US | BLS API v2 | `api.bls.gov/publicAPI/v2/timeseries/data/` | `USD/hour` | `1` | Formatação monetária `US$` | `USD/hora` | `38.00` | `38` | `US$ 38,00 /hora` | `2026-10-01` | APROVADO |
| `US_GDP_GROWTH_ANNUAL` | `NY.GDP.MKTP.KD.ZG` | US | World Bank | `api.worldbank.org/v2/country/USA/indicator/...` | `% a.a.` | `1` | Nenhuma | `% a.a.` | `2.161382` | `2.161382` | `2,16 % a.a.` | `2025-12-31` | APROVADO |
| `US_UNEMPLOYMENT_ANNUAL` | `SL.UEM.TOTL.ZS` | US | World Bank | `api.worldbank.org/v2/country/USA/indicator/...` | `%` | `1` | Nenhuma | `%` | `4.198` | `4.198` | `4,20 %` | `2025-12-31` | APROVADO |
| `EU_ECB_DFR_RATE` | `FM.B.U2.EUR.4F.KR.DFR.LEV` | EU | ECB Data Portal | `data-api.ecb.europa.eu/service/data/FM/...` | `% a.a.` | `1` | Parser SDMX-JSON | `% a.a.` | `2.5` | `2.5` | `2,50 % a.a.` | `2026-09-16` | APROVADO |
| `EU_ECB_MRO_RATE` | `FM.B.U2.EUR.4F.KR.MRR_FR.LEV` | EU | ECB Data Portal | `data-api.ecb.europa.eu/service/data/FM/...` | `% a.a.` | `1` | Parser SDMX-JSON | `% a.a.` | `2.65` | `2.65` | `2,65 % a.a.` | `2026-09-16` | APROVADO |
| `EU_EUROSTAT_HICP_YOY` | `prc_hicp_minr:EA21` | EU | Eurostat | `ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr` | `% a.a.` | `1` | Parser JSON-stat 2.0 (COICOP 2018 / EA21) | `% a.a.` | `3.7` | `3.7` | `3,70 % a.a.` | `2026-11-01` | APROVADO |
| `EU_EUROSTAT_UNEMPLOYMENT` | `une_rt_m:EA21` | EU | Eurostat | `.../data/une_rt_m` | `%` | `1` | Parser JSON-stat 2.0 | `%` | `6.6` | `6.6` | `6,60 %` | `2026-10-01` | APROVADO |
| `EU_EUROSTAT_GDP_QOQ` | `namq_10_gdp:EA21` | EU | Eurostat | `.../data/namq_10_gdp` | `% trimestral` | `1` | Parser JSON-stat 2.0 (`YYYY-QQ` → fim do trimestre) | `% trimestral` | `0.4` | `0.4` | `0,40 % trimestral` | `2026-09-30` | APROVADO |
| `EU_CPI_ANNUAL` | `FP.CPI.TOTL.ZG` | EU | World Bank | `api.worldbank.org/v2/country/EMU/indicator/...` | `% a.a.` | `1` | Nenhuma | `% a.a.` | `2.466058` | `2.466058` | `2,47 % a.a.` | `2025-12-31` | APROVADO |
| `EU_GDP_GROWTH_ANNUAL` | `NY.GDP.MKTP.KD.ZG` | EU | World Bank | `api.worldbank.org/v2/country/EMU/indicator/...` | `% a.a.` | `1` | Nenhuma | `% a.a.` | `1.411072` | `1.411072` | `1,41 % a.a.` | `2025-12-31` | APROVADO |

---

## 3. Câmbio (FX), Fundamentos Corporativos e Criptoativos

| Código Interno | ID Oficial | Provedor | Endpoint | Unidade Original | Escala Original | Transformação Aplicada | Unidade Normalizada | Valor Original | Valor Backend | Valor Frontend (`pt-BR`) | Data de Referência | Resultado |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | ---: | ---: | :--- | :---: | :---: |
| `FX:GLOBAL:USD/BRL` | `USD/BRL` | Frankfurter v2 (ECB) / BCB PTAX | `/api/v1/rates/latest`, `/api/v1/convert` | `BRL por 1 USD` | `1` | Decimal 128-bit + arredondamento ISO 4217 (`BankersEven`) | `BRL` (`2` casas) | `5.5788` | `5.578800` (`100 USD → 557.88 BRL`) | `R$ 557,88` | `2026-12-02` | APROVADO |
| `FX:GLOBAL:USD/JPY` | `USD/JPY` | Frankfurter v2 (ECB) | `/api/v1/convert` | `JPY por 1 USD` | `1` | `minorUnits=0` (ISO 4217 JPY) | `JPY` (`0` casas) | `160.50` | `160.500000` (`100 USD → 16050 JPY`) | `¥ 16.050` | `2026-12-02` | APROVADO |
| `CVM:9512` (Petrobras) | `CD_CVM 9512` | CVM Dados Abertos | `/api/v1/fundamentals/br/9512` (DFP/ITR ZIP) | `BRL (MIL)` | `10^3` (`ESCALA_MOEDA=MIL`) | Deduplicação `TP_MERC` + multiplicação por `1.000`; Passivo = `2.01 + 2.02` | `BRL` (absoluto) | Receita `462.573.000` (mil) | `462573000000.00` | `R$ 462,57 bi` | `2026-09-30` (`ITR`) | APROVADO |
| `CVM:4170` (Vale) | `CD_CVM 4170` | CVM Dados Abertos | `/api/v1/fundamentals/br/4170` (DFP/ITR ZIP) | `BRL (MIL)` | `10^3` (`ESCALA_MOEDA=MIL`) | Idem (consolidado, maior versão) | `BRL` (absoluto) | Receita `156.154.000` (mil) | `156154000000.00` | `R$ 156,15 bi` | `2026-09-30` (`ITR`) | APROVADO |
| `SEC:AAPL` (Apple) | `CIK 0000320193` | SEC EDGAR CompanyFacts | `/api/v1/fundamentals/us/AAPL` | `USD` / `USD/shares` | `1` | Extração XBRL `us-gaap` (`10-K` / `10-Q`) | `USD` / `USD/ação` | Receita `478830000000` | `478830000000` | `US$ 478,83 bi` | `2026-09-26` (`10-K`) | APROVADO |
| `SEC:MSFT` (Microsoft) | `CIK 0000789019` | SEC EDGAR CompanyFacts | `/api/v1/fundamentals/us/MSFT` | `USD` / `USD/shares` | `1` | Extração XBRL `us-gaap` | `USD` / `USD/ação` | Receita `92279000000` | `92279000000` | `US$ 92,28 bi` | `2026-09-30` (`10-Q`) | APROVADO |
| `CRYPTO:GLOBAL:BTC` | `btc` (`PriceUSD`, `CapMrktCurUSD`, `volume_reported_spot_usd_1d`) | Coin Metrics Community API (`CC BY-NC 4.0`) | `/api/v1/markets/crypto`, `/api/v1/markets/crypto/BTC` (`1d UTC`) | `USD` | `1` | Decimal 128-bit (`ToEven`); variação diária consecutiva `((curr/prev)-1)×100`; cache Redis 60m/6h + PostgreSQL | `USD` (`daily`) | `58913.2470236148` (ant. `59596.6386637873`; Cap `1.18535e12`; Vol `7.09992e9`) | `58913.2470236148` (`-1.146695%`, Cap `1185353925551.2077`, Vol `7099921280.1349`, `365` pts) | `US$ 58.913,25` (`-1,15%`, `US$ 7,10 bi`, `US$ 1,19 tri`) | `2026-12-02` | APROVADO |
| `CRYPTO:GLOBAL:ETH` | `eth` | Coin Metrics Community API (`CC BY-NC 4.0`) | `/api/v1/markets/crypto` | `USD` | `1` | Idem | `USD` (`daily`) | `1645.39660286382` | `1645.3966028638` (`-0.951557%`, Cap `201187783329.5489`, Vol `2547365388.9215`) | `US$ 1.645,40` (`-0,95%`, `US$ 2,55 bi`, `US$ 201,19 bi`) | `2026-12-02` | APROVADO |
| `CRYPTO:GLOBAL:SOL` | `sol` (`PriceUSD`, `volume_reported_spot_usd_1d`) | Coin Metrics Community API (`CC BY-NC 4.0`) | `/api/v1/markets/crypto`, `/api/v1/markets/crypto/SOL` | `USD` | `1` | `CapMrktCurUSD` indisponível na camada Community (excluído do lote Cap para evitar HTTP 403) → `null` | `USD` (`daily`) | `70.57693339317` (ant. `72.4947981277251`; Vol `792445061.136064`) | `70.5769333932` (`-2.64552%`, Vol `792445061.1361`, `marketCap=null`, `365` pts) | `US$ 70,58` (`-2,65%`, `US$ 792,45 mi`, Cap `—`) | `2026-12-02` | APROVADO |
| `CRYPTO:GLOBAL:XRP` / `ADA` / `DOGE` / `USDC` / `LINK` / `BNB` / `AVAX` / `DOT` | `xrp,ada,doge,usdc,link,bnb,avax,dot` | Coin Metrics Community API (`CC BY-NC 4.0`) | `/api/v1/markets/crypto` (11 ativos no total; `11` linhas no PostgreSQL, `0` linhas CoinGecko) | `USD` | `1` | Precisão dinâmica para moedas `< US$ 1`; `CapMrktCurUSD` ausente (`BNB`, `DOT`, `AVAX`, `SOL`) mantido `null` → `—` | `USD` (`daily`) | `DOGE=0.05772303`, `ADA=0.14377872`, `BNB=558.627795`, `AVAX=6.379463`, `DOT=0.659898`, `LINK=8.836392`, `XRP=0.927017`, `USDC=0.999775` | Todos os 11 persistidos com `PriceUSD` + `volume_reported_spot_usd_1d`; `7` com `CapMrktCurUSD` | Tabela própria + gráficos 30D/90D/365D + TradingView preservado | `2026-12-02` | APROVADO |

---

## 4. Calculadoras Financeiras (6 módulos — Verificação Matemática Independente)

| Calculadora | Caso Homologado | Fórmula / Convenção | Cálculo Independente | Retorno Backend | Exibição Frontend | Resultado |
| :--- | :--- | :--- | ---: | ---: | :--- | :---: |
| **1. Juros Compostos** | `R$ 10.000` + `R$ 500/mês`, `12% a.a.`, `24 meses` (`EndOfPeriod`) | $i_m = (1+0{,}12)^{1/12}-1 = 0{,}0094887929$; $VF = P(1+i_m)^{24} + A \frac{(1+i_m)^{24}-1}{i_m}$ | `R$ 25.949,29` (Juros `R$ 3.949,29`) | `25949.29` (Juros `3949.29`, `25` pts `0..24`) | `R$ 25.949,29` + eixo `Meses decorridos (0 a 24)` | APROVADO |
| **1b. Juros Compostos (Início)** | Mesmo caso com `ContributionTiming = BeginningOfPeriod` | Aporte rende juros no próprio mês | `R$ 26.076,49` (Juros `R$ 4.076,49`) | `26076.49` (Juros `4076.49`) | `R$ 26.076,49` | APROVADO |
| **2. Renda Fixa (CDB)** | `R$ 10.000`, `12% a.a.`, liquidação `2025-01-01` a `2026-01-01` | ACT/365F, 365 dias, IR 17,5%, sem IOF/taxa | Bruto `11.200,00`; IR `210,00`; líquido `10.990,00` | `10990.00` | Backend autoritativo | APROVADO no modelo explicitado |
| **2b. Renda Fixa com aportes** | `10.000 + 500/mês`, `12% a.a.`, `2025-01-01` a `2027-01-01`, aportes finais | 25 lotes, 730 dias do inicial; IR por lote | Bruto `25.952,62`; IR `638,04`; líquido `25.314,58` | `25314.58`; última evolução igual | `R$ 25.314,58`, quatro faixas de IR | APROVADO — E2E real |
| **3. Comparador** | `20.000 + 500/mês`, `24m`, início `2025-01-01`, CDI `13,75%` | Mesma engine/lotes; CDB 100%, LCI 90%, Tesouro prefixado 12,5% com taxa 0,2% | Líquidos: `38.320,13` / `38.663,81` / `37.601,60` | Mesmos valores; LCI continua vencedora | Tabela comparativa real | APROVADO — E2E real |
| **4. Inflação (IPCA Real)** | `R$ 1.000`, `2024-01-01` a `2025-12-31` (série oficial BCB SGS `433`) | $\prod_{t=1}^{24}(1 + \pi_t/100) = 1{,}093017$ | `R$ 1.093,02` (`+9,3017%`, poder compra `91,4899%`) | `1093.02` (`24` meses BCB/SGS) | `R$ 1.093,02` | APROVADO |
| **5. Rentabilidade Real** | Nominal `13,5%`, Inflação `4,5%` | Equação de Fisher: $\frac{1{,}135}{1{,}045}-1 = 8{,}612440\%$ | `8,6124%` | `8.6124%` | `8,61%` | APROVADO |
| **6. Compras Internacionais** | `US$ 100`, câmbio `5,5788`, spread `4%`, IOF `3,5%` (Decreto nº 12.499/2025) | Base `557,88`; Spread `22,3152`; Sub `580,1952`; IOF `3,5%` = `20,3068`; Total `600,5020` | `R$ 600,50` (Taxa efetiva `6,005020`) | `600.50` (`base=557.88`, `spread=22.32`, `tax=20.31`, `allIn=6.005020`) | `R$ 600,50` + nota Decreto nº 12.499/2025 | APROVADO |

## 5. Fontes, metodologia e regressões da revisão 2026-12-03

### Minério e persistência

Fonte: [World Bank Pink Sheet, 2026-12-02, pp. 2–3](https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Pink-Sheet-December-2026.pdf). `IRON_ORE`, finos 62% Fe, spot CFR China, média mensal nominal, escala 1, dólares por tonelada métrica seca (`USD/dmt`); novembro/2026 = 90,6. O PDF distingue `dmt` de `dmtu` (antiga cotação por unidade de 1% Fe). [World Bank fevereiro/2012, p. 8](https://documents1.worldbank.org/curated/en/496391468337295606/pdf/667740BRI00PUB0sReview0February2012.pdf) documenta o encerramento da referência contratual brasileira e 62% desde dezembro/2008 (antes, 63,5%). Séries antigas não devem ser encadeadas como se a especificação fosse idêntica.

Migration `20261203120000_CorrectIronOreSpotUnit`: UPDATE transacional e idempotente, restrito ao código/provedor/USD/MonthlyAverage/datas >= 2008-12-01. Corrigidos 17 rótulos; valores preservados entre 90,6 e 108,6. Contagens imediatamente antes/depois: 1.461 commodities, 1.554 indicadores, 0 snapshots de mercado, 71 eventos. Leituras posteriores podem acrescentar backfills oficiais. Teste em PostgreSQL confirma 1 alteração na primeira aplicação e 0 na repetição, preservando data antiga e outra série. API, cartão, gráfico e CSV real retornam `USD/dmt`; formatador mantém dmtu distinto para dados históricos legítimos. Parser OOXML preserva valores e lê shared/inline strings. A descarga direta da planilha pelo cliente de auditoria retornou 403; não houve tentativa de contornar a barreira. O PDF oficial fornece a referência independente, e a integração existente permaneceu operacional.

### Renda fixa e comparador

Antes: `months * 30`, uma alíquota sobre ganho agregado e CDI percentual aplicado diretamente à taxa anual; juros líquidos negativos eram zerados em um campo. Agora: datas de liquidação, dias corridos por lote, agenda real de meses e aportes datados opcionais; IOF antes do IR; faixas individuais e consolidação após liquidação. Detalhes, precisão e hipóteses estão no [contrato HTTP](api-contracts.md#8-datas-lotes-e-precisão-da-renda-fixa-revisão-2026-12-03).

Legislação consultada em 2026-12-03: [Lei 11.033/2004, art. 1](https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2004/lei/l11033.htm), [Receita Federal, tabela 2026](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026), [Decreto 6.306/2007, art. 32 e anexo compilados](https://www2.camara.leg.br/legin/fed/decret/2007/decreto-6306-14-dezembro-2007-566561-normaatualizada-pe.html), [regras do Tesouro](https://www.tesourodireto.com.br/sobre-o-tesouro/regras-e-regulamento), [B3: LCI/LCA 2026](https://borainvestir.b3.com.br/tipos-de-investimentos/renda-fixa/lci-lca-e-lc/investimentos-isentos-como-declarar-lci-e-lca-corretamente-no-imposto-de-renda-2026/). A MP 1.303/2025 teve vigência encerrada; não foi usada como regra vigente. Na sobreposição de dia 180 no resumo da Receita prevalece o art. 1 da lei: até 180 = 22,5%; 181–360 = 20%; 361–720 = 17,5%; acima de 720 = 15%. Simulações futuras assumem manutenção dessas regras.

Referências independentes em Python Decimal, precisão 60, exponenciação fracionária e soma diária explícita de taxas (não chamada à engine):

| Caso | Resultado esperado e verificado |
| --- | --- |
| Dois lotes, 10.000 por 400 dias e 5.000 por 180 dias, 12% | Bruto 16.609,78; IR 231,42 + 64,66 = 296,08; líquido 16.313,70; HTTP e última evolução iguais |
| Resgate 15 dias, 10.000 a 12% | IOF 23,34; IR 5,25; líquido 10.018,09; interface móvel EN-US validada |
| Resgate 29 dias | IOF 2,71; IR 19,74; líquido 10.068,00 |
| 365 dias, 12%, taxa 0,2% | Bruto 11.200,00; taxa 21,17; IR 210,00; líquido 10.968,83 |
| Taxa de retorno zero, custo 2%, 365 dias | Líquido 9.800,00; juros líquidos -200,00; gráfico não mascara perda |
| 92% do CDI anual 12% | Taxa anual equivalente 10,989372%; percentual aplicado à taxa diária base 252 |
| Juros compostos originais | 25.949,29; total aportado 22.000,00; juros 3.949,29 — preservados |

Cobertura adicional: limites exatos de IR 180/181/360/361/720/721, aportes no início/fim, meses de 28/29/30/31 dias, ano bissexto, taxa zero, isenção, alíquota customizada, custo maior que rendimento, 1.200 meses, limites monetários, datas inválidas e contratos HTTP. Expectativas antigas de 6/12/24 meses foram corrigidas porque dias reais ultrapassam 180/360/720; não houve alteração para preservar resultado financeiramente errado.

IPCA 2024–2025: consulta independente direta ao BCB SGS 433 retornou 24 observações; composição Decimal = 1,0930170574487165591265740170891985661003867523891 e 1.000 corrigidos = 1.093,02. Cobertura incompleta, incluindo último mês, é rejeitada. Datas informadas são normalizadas para meses inclusivos.

### Licença e limite da homologação

A [governança de provedores](data-providers.md#5-verificação-coingecko-demo-em-2026-12-03) substitui a alegação anterior de conformidade automática do Demo por TTL. Operações CoinGecko públicas programáticas foram bloqueadas e o adapter de chamadas/contador mensal sem durabilidade foi removido. O módulo preserva widgets TradingView, busca de identificadores e favoritos, com USDT separado de USD. A tabela própria e histórico agregado continuam indisponíveis; o escopo programático de cripto permanece não homologado. A documentação não atesta autorização jurídica inexistente ou consumo individual da conta não consultado.

### Segurança, organização e infraestrutura

Cinco credenciais DPAPI lidas com sucesso, valores não impressos. Busca exata em arquivos versionados, bundle de produção, logs do container e argumentos de processos encontrou zero valores dessas credenciais. Gitleaks com `--redact` verificou 115 commits sem achados; npm audit e NuGet (incluindo transitivos) sem vulnerabilidades reportadas. Mensagens HTTP e traces de EIA/BEA protegidos; erros do migrator sem conteúdo de credenciais.

PostgreSQL e Redis preservados; Redis real sem RDB/AOF; migrator Exited(0), API saudável e readiness `Healthy/Ready/Connected`; frontend responde em localhost:3000. Não houve exclusão de bancos/volumes, FLUSHALL, force push, merge, tag/release ou alteração da versão.

Arquivos permanentes novos: `FinancialMath.cs` (aritmética decimal compartilhada), `FixedIncomeTaxPolicy.cs` (política fiscal única) e migration seletiva do minério. `CompoundInterestCalculator` mantém apenas o contrato de compatibilidade, delegando à engine única. Não foram criados backups, ZIPs ou scripts descartáveis. Relatórios de cobertura e Playwright são artefatos ignorados das suítes existentes, não código versionado.

### Resultado das suítes locais

| Verificação | Evidência final local |
| --- | --- |
| Backend | 91 testes aprovados: 68 unitários/FsCheck, 3 arquitetura, 20 integração/HTTP/PostgreSQL/Redis; 0 reprovados |
| Frontend | 89 testes em 19 arquivos; lint, type-check e build aprovados |
| Coverage | Statements 85,50%; branches 72,65%; funções 77,93%; linhas 85,88%; thresholds originais 80/70/75/80 preservados |
| Navegador | 6 E2E determinísticos e 4 E2E reais Docker aprovados; sem mocks na homologação real; CSV minério, calculadoras, lotes, IOF em 15 dias, busca, favoritos, PT-BR/EN-US, tema e móvel |
| Segurança | Gitleaks histórico e diff com redação aprovados, npm 0 vulnerabilidades, NuGet sem vulneráveis reportados, 5 credenciais DPAPI preservadas |
| Limitações de ferramentas | Navegador integrado indisponível (`service_info`); Chromium real usado pelo Playwright local. Inspeção visual da captura móvel executada; gráfico ajustado para rolagem horizontal, preservando legibilidade dos eixos. Aviso de bundle >500 kB permanece não bloqueante; thresholds não alterados. |

Revalidação operacional: Frankfurter, BCB PTAX, BCB SGS, ECB, Eurostat, BIS, World Bank, Pink Sheet, BCB IC-Br, IBGE Calendar, calendário internacional, EIA, BLS, BEA, CVM e SEC com evidências em ingestão, metadados e fluxos reais. CVM teve catálogo renovado especificamente e SEC AMZN respondeu 200 para consulta não usada anteriormente nesta validação. SIDRA apresentou falha transitória (fallback persistido corretamente sinalizado `PartiallyOperational`); consulta direta oficial retornou 200/17 linhas em aproximadamente 1,1 s e backfill pelo endpoint existente recuperou `Operational` com sucesso em 2026-12-03. CoinGecko permanece `LicenseRestricted`, sem reteste de autenticação nem consumo de quota. O estado `Operational` da governança combina tentativas em runtime e observações persistidas; não equivale a garantir disponibilidade futura ou fonte sem atraso.

Após os fluxos, commodities passaram a 1.601 por backfill oficial; indicadores 1.554, snapshots 0 e eventos 71. Nenhuma perda de dados observada. O arquivo ignorado `frontend/debug.log` é preexistente (2026-12-02) e foi preservado. Nenhum arquivo temporário ou backup foi incluído. Os checks remotos devem ser associados ao HEAD efetivo da PR; evidências de commits anteriores não aprovam automaticamente o novo HEAD.

**Veredito do escopo integral:** ETAPA 03 NÃO HOMOLOGADA — CRITÉRIOS ESSENCIAIS AINDA NÃO SATISFEITOS. As correções implementadas e testadas podem ser revisadas na PR #24; tabela própria e histórico programático de cripto exigem operação expressamente autorizada. Não houve merge nem publicação de beta.

### Correção dos alertas CodeQL de logs

O primeiro CodeQL agregado do HEAD `3e1f6aa` concluiu com sucesso, mas apontou três alertas médios `cs/log-forging` (#8, #9 e #10) em código preexistente. Eles foram tratados, não ignorados: logs de failover deixam de incluir moeda/par do pedido; namespaces de cache passam a ser literais de uma lista fechada, sem símbolos, datas ou fragmentos de chaves. Quatro regressões verificam chaves com CR/LF e ausência de conteúdo injetado em telemetria. Os limites de cache, failover e rate limiting permanecem preservados. O resultado remoto definitivo deve ser conferido no HEAD que contém essa correção.


## Observatório financeiro global — homologação local de 2026-12-05

Escopo: substituir exclusivamente o corpo da Visão Geral por Globo.GL/Three.js, controles essenciais, legenda, tooltip, painel Panorama/Mercados/Fluxos e faixa TradingView. Hero, blocos antigos e footer foram retirados dessa rota. Header/navbar aprovados foram preservados nesta etapa; o footer continua nas outras rotas. A árvore já continha alterações visuais locais anteriores ao trabalho, portanto o diff contra HEAD também as inclui.

Referência inspecionada: [GRIP UC21](https://grip3d.com/uc21) e [detalhes do produto](https://www.grip3d.com/uc21/details), via REA e observação controlada no navegador. Foram observados rotação, hover, seleção, pausa, centros, oceano escuro e 177 polígonos em âmbar. Os próprios detalhes distinguem estimativas antigas de índices e arcos ilustrativos; esses números e conexões **não** foram transferidos. A implementação usa geografia e fontes oficiais próprias, sem iframe da referência, imagem do globo ou extração de valores de widgets. A entrada lateral B+C e as três abas seguem o pedido, ampliando o painel simples da referência.

| Validação | Evidência final |
|---|---|
| Backend Release | 81 unitários, 28 integrações PostgreSQL/Redis e 3 de arquitetura; sem testes ignorados |
| Integridade nova | Licenças das 16 séries, agregados fora do catálogo, valores nulos/negativos/zero, precisão e status, paginação, política compartilhada do euro, provider 429/503, revisão idempotente e snapshot concorrente |
| Falha de atualização | Valor antigo persistido preservado com `isStale`, cancelamento propagado; provider legado recente não bloqueia lote ECB estrito |
| Frontend | 100 testes Vitest; limites 80/80/75/70 mantidos; types/lint/build aprovados |
| Playwright determinístico | 7 fluxos do conversor/header/navegação; observatório com fixtures, erro 503/retry e perda de contexto |
| Playwright real | 5 fluxos amplos de dados financeiros, calculadoras, mercados/fundamentos, idiomas/tema/mobile e observatório com histórico real |
| Navegadores | 12 cenários determinísticos de observatório aprovados em Chrome, Edge, Firefox e WebKit |
| Acessibilidade/responsividade | Lista nacional alternativa ao canvas, controles nomeados, foco de fechamento, abas por setas, seleção por teclado no SVG, reduced motion, 320/390/768/1024/1440px sem overflow global; controles móveis de 44px |
| Carga/isolamento | Script k6 existente estendido; bancos/credenciais de teste, read-only API e transporte externo bloqueado; resultados em performance-baseline |
| Segurança | npm audit completo e NuGet transitivo sem vulnerabilidades; Gitleaks no diff e arquivos novos sem achados; nenhum acesso às credenciais definitivas |
| Preservação | 1.563 observações legadas presentes; 297 registros FX legados preservados e 1.102 ECB explícitos adicionados. Nenhum volume existente foi removido |
| Git | Branch `feat/design-production`, HEAD `078645bebc8f41f8f9a4babd686de0ce179ae3c8`; sem stage/commit/push/PR/merge/tag/release/deploy público |

Arquivos e dependências: `globe.gl`, `three`, tipos Three como dev dependency; um ciclo de cena imperativo dentro do componente lazy, sem wrapper React adicional nem motor próprio. Dados geográficos/licenças ficam em recursos da Application; novas funções dos clientes existentes usam a resiliência/telemetria atuais. O seletor de última observação foi agrupado em SQL, eliminando o N+1 anterior. Flags por país reutilizam o componente existente. Foram removidos o bitmap antigo, a fonte serifada sem consumidor e os estilos/conversores temporais exclusivos da composição retirada; não foram mantidos backups.

Comparação ao HEAD (que antecede parte das alterações visuais já locais): Overview 13.743→8.487 bytes, CSS compartilhado 10.764→aprox.21.800 bytes, layout 9.805→9.310 bytes. Novos recursos/código Application do observatório: aprox.298kB (principalmente geografia); pasta frontend do observatório: aprox.46kB incluindo testes. Bundle 3D lazy de aprox.582kB gzip é a principal adição; o aviso de tamanho permanece explícito.

Limitações para homologação: não foi comprovada a meta de 60 FPS neste host; WebKit headless usou corretamente a alternativa geográfica após qualidade mínima. Sessões longas/dispositivos físicos não foram homologados. Séries anuais podem ser muito antigas e dívida/bolsas têm cobertura parcial, com período original exposto. Acesso bilateral IMF/Comtrade segue desabilitado e nenhum arco é inferido. Widgets podem impor restrições próprias por bolsa; não há scraping nem garantia de disponibilidade externa. O veredito integral não é declarado enquanto essas condições de desempenho/dispositivo exigirem validação do proprietário.


A corrida de carregamento externo do ticker foi reproduzida com transporte atrasado durante mudança de tema e saída da rota. A correção preserva integralmente o embed e sua configuração: conserva somente o wrapper pendente fora do DOM até `load/error`, evitando que o script oficial encontre pai nulo. Não encapsula, extrai nem replica dados financeiros. Uma regressão cobre as duas transições; os fluxos reais continuam verificando ausência de erros de página.
