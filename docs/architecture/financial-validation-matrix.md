# Aurora FX 3.0 — Matriz Permanente de Validação Financeira

Este documento registra a homologação técnica ponta a ponta (**Fonte Oficial → Adapter → Normalização → PostgreSQL/Redis → API `/api/v1` → Front-end → Browser Real**) de todas as séries financeiras, econômicas, de commodities, fundamentos corporativos, criptoativos, câmbio e calculadoras da **Etapa 03** do Aurora FX 3.0.

- **Data da homologação local (Docker Compose real):** `2026-12-02`
- **Integridade de dados:** 0 valores fictícios, 0 mock em produção, 0 erros de escala, 0 distorções de unidade.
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
| `WB_IRON_ORE` | `IRON_ORE` | World Bank Pink Sheet | `CMO-Historical-Data-Monthly.xlsx` | `$/dmtu` | `1` | Extração OOXML nativa, `MonthlyAverage` | `USD/dmtu` | `90.6` | `90.6` | `US$ 90,60 /dmtu` | `2026-11-01` | APROVADO |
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
| `CRYPTO:GLOBAL:BTC` | `bitcoin` | CoinGecko Demo API | `/api/v1/markets/crypto` (Redis TTL `<=10m`, 0 linhas PostgreSQL) | `USD` | `1` | Cache efêmero sem persistência durável e sem CSV | `USD` | `58970.00` | `58970.000000` (`symbol=BTC`) | `US$ 58.970,00` | `2026-12-02` | APROVADO |

---

## 4. Calculadoras Financeiras (6 módulos — Verificação Matemática Independente)

| Calculadora | Caso Homologado | Fórmula / Convenção | Cálculo Independente | Retorno Backend | Exibição Frontend | Resultado |
| :--- | :--- | :--- | ---: | ---: | :--- | :---: |
| **1. Juros Compostos** | `R$ 10.000` + `R$ 500/mês`, `12% a.a.`, `24 meses` (`EndOfPeriod`) | $i_m = (1+0{,}12)^{1/12}-1 = 0{,}0094887929$; $VF = P(1+i_m)^{24} + A \frac{(1+i_m)^{24}-1}{i_m}$ | `R$ 25.949,29` (Juros `R$ 3.949,29`) | `25949.29` (Juros `3949.29`, `25` pts `0..24`) | `R$ 25.949,29` + eixo `Meses decorridos (0 a 24)` | APROVADO |
| **1b. Juros Compostos (Início)** | Mesmo caso com `ContributionTiming = BeginningOfPeriod` | Aporte rende juros no próprio mês | `R$ 26.076,49` (Juros `R$ 4.076,49`) | `26076.49` (Juros `4076.49`) | `R$ 26.076,49` | APROVADO |
| **2. Renda Fixa (CDB)** | `R$ 10.000`, `100% CDI` (`13,15% a.a.`), `12 meses` (`360 dias`), IR regressivo | Bruto `11.315,00`; IR `20%` (`181–360d`) = `263,00`; Líq. `11.052,00` | `R$ 11.052,00` (`10,52%`) | `11052.00` (`IR 20% = 263.00`) | `R$ 11.052,00` | APROVADO |
| **2b. Renda Fixa (LCI Isenta)** | `R$ 10.000`, `90% CDI` (`11,835% a.a.`), `12 meses`, Isento IR | Bruto = Líquido = `11.183,50`, IR `0,00` | `R$ 11.183,50` (`11,835%`) | `11183.50` (`IR = 0.00`) | `R$ 11.183,50` | APROVADO |
| **3. Comparar Cenários** | `R$ 10.000 + R$ 500/mês`, `24m`: CDB 100% CDI vs LCI 90% CDI vs IPCA+ 6% (`0,2%` custódia) | IR regressivo `17,5%` (`720d`) em tributáveis vs `0%` na LCI | Melhor líquido: `LCI/LCA 90% CDI` (`25.892,69` > `25.585,07` > `24.849,20`) | `bestNetScenarioLabel = "LCI/LCA 90% CDI"` | Destaque visual + tabela comparativa | APROVADO |
| **4. Inflação (IPCA Real)** | `R$ 1.000`, `2024-01-01` a `2025-12-31` (série oficial BCB SGS `433`) | $\prod_{t=1}^{24}(1 + \pi_t/100) = 1{,}093017$ | `R$ 1.093,02` (`+9,3017%`, poder compra `91,4899%`) | `1093.02` (`24` meses BCB/SGS) | `R$ 1.093,02` | APROVADO |
| **5. Rentabilidade Real** | Nominal `13,5%`, Inflação `4,5%` | Equação de Fisher: $\frac{1{,}135}{1{,}045}-1 = 8{,}612440\%$ | `8,6124%` | `8.6124%` | `8,61%` | APROVADO |
| **6. Compras Internacionais** | `US$ 100`, câmbio `5,5788`, spread `4%`, IOF `3,5%` (Decreto nº 12.499/2025) | Base `557,88`; Spread `22,3152`; Sub `580,1952`; IOF `3,5%` = `20,3068`; Total `600,5020` | `R$ 600,50` (Taxa efetiva `6,005020`) | `600.50` (`base=557.88`, `spread=22.32`, `tax=20.31`, `allIn=6.005020`) | `R$ 600,50` + nota Decreto nº 12.499/2025 | APROVADO |
