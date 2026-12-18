# Meridian (Aurora FX 3.0) — Financial Data Providers & Governance Policy

Este documento registra a matriz oficial de governança, licenciamento, atribuição, cotas, separação entre estado de configuração e saúde operacional (`ConfigurationState` vs. `HealthStatus`) dos **22 provedores** catalogados no **Meridian** (namespaces internos `Aurora.*`).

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
| **Coin Metrics Community API** | `coinmetrics` | Criptoativos (11 ativos: `PriceUSD`, `volume_reported_spot_usd_1d`, `CapMrktCurUSD` quando disponível e histórico diário 1d UTC) | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) (uso público, educacional e não comercial autorizado com atribuição; uso comercial requer licença Pro) | Sim | Sim *(não comercial)* | `Data provided by Coin Metrics Community API (CC BY-NC 4.0 — https://docs.coinmetrics.io/)` | PostgreSQL (`market_asset_snapshots`) + Redis (60 min cotações / 6h histórico) |

---

## 2. Provedores Gratuitos com Chave Registrada (Secret Store Local via Windows DPAPI / Env Vars)

| Provedor | Slug | Domínio | Licença / Termos | Exibição Pública | Redistribuição / Persistência | Variáveis de Configuração |
| --- | --- | --- | --- | :---: | :---: | --- |
| **U.S. EIA Open Data v2** | `eia` | Commodities de Energia (WTI, Brent, Henry Hub, Estoques Comerciais `WCESTUS1`) | Domínio público (Governo dos EUA), gratuito com chave registrada; 3 clients HTTP isolados por rota | Sim | Sim (PostgreSQL + Redis) | `Providers__Eia__Enabled`, `Providers__Eia__ApiKey` |
| **U.S. BLS Public Data API v2** | `bls-v2` | Macroeconomia EUA (CPI-U, Core CPI, Desemprego, Payrolls, PPI, Salário-Hora) | Domínio público (Governo dos EUA), gratuito com chave registrada | Sim | Sim (PostgreSQL + Redis) | `Providers__Bls__Enabled`, `Providers__Bls__ApiKey` |
| **U.S. BEA NIPA API** | `bea` | Contas Nacionais EUA (PIB Nominal/Real normalizados de `UNIT_MULT=6`, Crescimento PIB, PCE, Core PCE) | Domínio público (Governo dos EUA), gratuito com chave registrada | Sim | Sim (PostgreSQL + Redis) | `Providers__Bea__Enabled`, `Providers__Bea__ApiKey` |
| **CoinGecko Demo API** | `coingecko` | REST de criptoativos bloqueado; exibição alternativa via TradingView | Demo sem direitos comprovados para redistribuição JSON pública | Não habilitada no Aurora | Nenhuma chamada, cache ou persistência | Credencial DPAPI preservada; não libera operações públicas |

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

## 5. Verificação CoinGecko Demo em 2026-12-03

Fontes oficiais: [API Terms, versão 2025-09-05](https://www.coingecko.com/en/api_terms), [pricing](https://www.coingecko.com/en/api/pricing), [licenças](https://support.coingecko.com/articles/1043089972-what-are-the-differences-between-commercial-and-custom-licenses), [documentação](https://docs.coingecko.com/), [widgets autorizados](https://support.coingecko.com/articles/3869576137-can-i-use-coingecko-s-data-in-using-widgets). O endereço solicitado `/en/api/terms` não ficou acessível; foi utilizado o endereço oficial `/en/api_terms`, também vinculado pelo pricing.

| Operação | Evidência e decisão técnica |
| --- | --- |
| Educacional / não comercial | Demo descrito como teste/exploração. Finalidade educacional não comprova direito de redistribuir respostas reutilizáveis publicamente. |
| Website público / atribuição | Licença depende do plano (§4.1.1). Atribuição é obrigatória (§4.3), mas não concede direitos comerciais ao Demo nem licença de redistribuição. `AllowsPublicDisplay=false` significa não habilitado para este uso no Aurora, não proibição universal de qualquer uso educacional. |
| Cache em memória / Redis / TTL | §6 condiciona armazenamento e pede atualização em até 24h e criptografia/segurança. Não existe autorização irrestrita por usar TTL de 10 minutos. Redis local real: `save=""`, `appendonly=no`; nenhuma mudança feita à persistência de outros módulos. Aurora não armazena dados CoinGecko em nenhum cache. |
| Durável / histórico | Não habilitados. PostgreSQL sem snapshots CoinGecko; histórico próprio indisponível. |
| JSON público / download / CSV / transformação | Sem autorização específica comprovada para dados reutilizáveis; normalizar/cachar não contorna a restrição. Endpoints retornam indisponibilidade antes de cache/BD/upstream; pesquisa não recupera snapshots restritos. Sem CSV/download. |
| Quota | Pricing anuncia 10.000 créditos/mês e 100 chamadas/min. Franquia individual e consumo da conta não foram acessados; não são apresentados como confirmados. Código público faz zero chamadas, inclusive em detalhe/pesquisa, eliminando consumo e retries dessa integração. Contador em memória removido por não comprovar quota mensal durável. |
| Alternativas | Widgets oficiais CoinGecko são explicitamente oferecidos para exibição gratuita. Os widgets TradingView existentes foram preservados como alternativa implementada: pares Binance em USDT, claramente distintos de preços agregados USD. Sem extração do conteúdo dos embeds ou criação de proxy. Favoritos/busca guardam identificadores próprios, sem preços restritos. |

Resolução (2026-12-03): o módulo programático de criptomoedas foi restaurado por meio da **Coin Metrics Community API** (`https://community-api.coinmetrics.io/v4/`, sem chave, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), limite de `10 req/6s` por IP), compatível com o escopo público, educacional e não comercial do Aurora FX. A CoinGecko Demo permanece estritamente bloqueada (`LicenseRestricted`), com zero chamadas, cache ou armazenamento, preservando a credencial DPAPI local sem uso. Limitações reais da camada Community: frequência diária (`1d UTC`), volume reportado spot (`volume_reported_spot_usd_1d`, não `volume_trusted_spot_usd_1d`, que retorna HTTP 403 na camada Community) e indisponibilidade de `CapMrktCurUSD` para `SOL` e `AVAX` (além de ausência eventual de observação recente para `BNB` e `DOT`, exibidos explicitamente como `—`, nunca zero).

## 6. Unidades e proteção de credenciais

[Pink Sheet de dezembro/2026](https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Pink-Sheet-December-2026.pdf), pp. 2–3: minério em dólares por tonelada métrica seca (`USD/dmt`), finos 62% Fe CFR China; novembro/2026 = 90,6. A especificação de 62% vale desde dezembro/2008; a antiga série contratual brasileira em dmtu (1% Fe) é distinta, conforme [World Bank, fevereiro/2012, p. 8](https://documents1.worldbank.org/curated/en/496391468337295606/pdf/667740BRI00PUB0sReview0February2012.pdf). Não foi aplicada conversão de preços. A migration corrige somente metadados de `WB_IRON_ORE`, desse provedor, USD, média mensal e datas desde 2008-12-01.

EIA/BEA exigem chaves em query; os clientes removem os loggers HTTP genéricos e a instrumentação de traces exclui esses dois hosts. Métricas registram slug/status/duração, sem URLs ou credenciais. O migrator registra o tipo da falha, sem mensagem potencialmente sensível. As cinco credenciais DPAPI permanecem fora do repositório; o launcher não coloca seus valores em argumentos nem build args.


## 7. Observatório financeiro global — 2026-12-05

O observatório reutiliza os clientes World Bank, BIS e Frankfurter, as tabelas financeiras, o cache Redis e o coordenador existentes. Hover é estritamente local; os três endpoints do observatório leem somente PostgreSQL/Redis. Não foram abertas, descriptografadas ou recuperadas credenciais nesta etapa. O backend local conservou seu ambiente autorizado sem inspeção. Os testes usam fontes públicas, respostas determinísticas e credenciais exclusivas de bancos descartáveis.

As 16 séries WDI foram verificadas individualmente em `sources/2/series/{code}/metadata?format=json`: `License_Type=CC BY-4.0`, `Periodicity=Annual`. O recurso `Observatory/Data/world-bank-metadata.json` preserva definição, origem, periodicidade, licença e URL de cada metadado; a autorização não é inferida apenas pelo nome do provedor. [Termos World Bank](https://data.worldbank.org/summary-terms-of-use).

| Grupo | Séries WDI habilitadas | Semântica |
|---|---|---|
| Panorama | NY.GDP.MKTP.CD; NY.GDP.PCAP.CD; NY.GDP.MKTP.KD.ZG; FP.CPI.TOTL.ZG; SL.UEM.TOTL.ZS; SP.POP.TOTL; GC.DOD.TOTL.GD.ZS | PIB corrente, PIB por habitante, crescimento real, inflação anual, desemprego modelado OIT, população estimada, dívida **do governo central** |
| Mercados | CM.MKT.LCAP.CD; CM.MKT.LDOM.NO | Capitalização ao fim do ano e número de empresas domésticas listadas |
| Fluxos | BX.KLT.DINV.CD.WD; BM.KLT.DINV.CD.WD; NE.EXP.GNFS.CD; NE.IMP.GNFS.CD; NE.RSB.GNFS.CD; BN.CAB.XOKA.CD; FI.RES.TOTL.CD | FDI líquido, comércio de bens e serviços, saldo externo, conta corrente; reservas incluindo ouro são estoque |

A ingestão usa a última observação não nula por economia e 12 observações históricas reais para PIB; exclui agregados e anos futuros. Referências anuais usam internamente 31/12 para ordenação, enquanto a interface apresenta o **ano**, sem tratá-lo como data de publicação. A precisão persistida é `numeric(24,8)` e a API devolve strings decimais; `obs_status` original é preservado. Não há preenchimento de lacunas, projeções próprias ou conversão de ausências em zero. Sincronização >36h e referência anual com mais de três anos são sinalizadas separadamente. Os módulos nacionais mensais/trimestrais mantêm seus contratos e não recebem os códigos `OBS_` na listagem antiga.

BIS `WS_CBPOL` fornece política monetária diária com definições nacionais: `D.XM` é compartilhada pelos **21 membros atuais da zona do euro**, incluindo Bulgária; usuários unilaterais do euro não recebem essa taxa por inferência. Séries nacionais antigas de membros são descartadas. [Uso permitido das estatísticas BIS](https://www.bis.org/about/legal/permitted-use-statistics), atribuição, ausência de endosso e tradução não oficial constam na metodologia. [Membros ECB](https://www.ecb.europa.eu/euro/intro/html/index.en.html).

O novo papel Frankfurter solicita explicitamente `providers=ECB`: o padrão atual da API v2 combina provedores e não comprovaria origem ECB. Um lote diário e um histórico mensal de três anos são persistidos; moedas sem cobertura ECB permanecem indisponíveis. A identidade USD/USD não é uma cotação externa. As nove moedas adicionais foram conferidas no catálogo ISO 4217 publicado pela SIX; nenhuma moeda existente foi removida. [Documentação Frankfurter](https://frankfurter.dev/).

Geografia: 177 polígonos Natural Earth 110m, catálogo separado de 224 economias/territórios, 217 economias World Bank. O catálogo trata explicitamente Kosovo/XKX, Taiwan e territórios sem código ISO; não usa código postal como ISO nem cria polígonos para ilhas ausentes nessa resolução. Países sem geometria continuam selecionáveis pela lista. Nomes e moedas correntes usam Unicode CLDR com datas de vigência e tender; moedas compartilhadas não implicam política monetária compartilhada. Natural Earth é [domínio público](https://www.naturalearthdata.com/about/terms-of-use/); a licença Unicode completa acompanha o recurso. Doze centros financeiros têm coordenadas Natural Earth de cidades reais, sem cotações embutidas.

Mercados usam exclusivamente o widget oficial TradingView. Foram corrigidos os identificadores FTSE:UKX, HSI:HSI e SP:XJO conforme os símbolos publicados. A existência de um símbolo não garante autorização de sua bolsa em todos os embeds; restrições são exibidas pelo próprio widget. Nenhum conteúdo é extraído, normalizado ou persistido. A faixa original conserva atribuição e referências CFD. [FAQ oficial sobre dados em widgets](https://www.tradingview.com/widget-docs/faq/data/).

Fluxos agregados funcionam sem autenticação. IMF/Comtrade bilaterais não foram habilitados sem acesso e licença demonstrados; nenhum arco internacional ou contraparte é inferido a partir de agregados nacionais.


Cobertura persistida de homologação (economias com ao menos uma observação, 2026-12-05; períodos podem ser antigos): PIB 214; PIB por habitante 214; crescimento 214; IPC 193; desemprego OIT 187; população 217; dívida central 109; capitalização 103; empresas listadas 106; FDI entrada 205; saída 199; exportações/importações/saldo externo 194 cada; conta corrente 200; reservas 182; política monetária 58. Há 2.556 pontos históricos de PIB. A presença de uma observação antiga não representa cobertura recente: a referência mais antiga de reservas é 1974 e o painel a sinaliza. A escala do snapshot usa os últimos registros de cada economia, não todo o histórico.

O store histórico existente aceita um provedor preferido com fallback. O novo observatório filtra explicitamente a procedência `Frankfurter/ECB reference` tanto no gate de atualização quanto no painel; uma série legada recente não satisfaz a ingestão ECB. Essa distinção tem regressão em PostgreSQL de teste. Após uma atualização FX, somente caches de mercados associados às moedas atualizadas são invalidados.
