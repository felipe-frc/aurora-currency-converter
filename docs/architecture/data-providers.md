# Aurora FX 3.0 — Financial Data Providers & Governance Policy

Este documento registra a matriz oficial de governança, licenciamento, atribuição, cotas e estado operacional dos provedores integrados ao **Aurora FX 3.0**.

> **Regra de Integridade**: nenhum módulo inventa cotações, variações, séries históricas ou expectativas de mercado. Provedores que exigem credencial não configurada ou licenciamento comercial para exibição pública permanecem explicitamente marcados como `CredentialRequired` ou `LicenseRestricted`.

---

## 1. Provedores Ativos e Autorizados para Exibição Pública

| Provedor | Slug | Domínio | Licença / Termos | Chave | Exibição Pública | Redistribuição | Atribuição Obrigatória | Cache / Frequência |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Frankfurter API v2 (BCE)** | `frankfurter-ecb` | Câmbio (FX) | MIT / ECB Reference Rates | Não | Sim | Sim | `Reference rates via Frankfurter / European Central Bank` | PostgreSQL + Redis (15 min / diário) |
| **BCB — PTAX** | `bcb-ptax` | Câmbio BRL | ODbL 1.0 (Dados Abertos BCB) | Não | Sim | Sim | `Fonte: Banco Central do Brasil — PTAX (Dados Abertos)` | PostgreSQL + Redis (15 min / diário) |
| **BCB — SGS** | `bcb-sgs` | Macroeconomia Brasil (9 séries) | ODbL 1.0 (Dados Abertos BCB) | Não | Sim | Sim | `Fonte: Banco Central do Brasil — SGS (Dados Abertos / ODbL)` | PostgreSQL + Redis (6h) |
| **World Bank Open Data API v2** | `world-bank` | Macroeconomia Internacional (EUA/UE) | CC BY 4.0 (+ resolução de disputas World Bank) | Não | Sim | Sim | `Source: World Bank Open Data (CC BY 4.0)` | PostgreSQL + Redis (6h / anual) |
| **BCB — SGS IC-Br** | `bcb-icbr` | Commodities (Índices Oficiais Mensais) | ODbL 1.0 (Dados Abertos BCB) | Não | Sim | Sim | `Fonte: Banco Central do Brasil — Índice de Commodities Brasil (IC-Br)` | PostgreSQL + Redis (6h / mensal) |
| **IBGE Serviço de Dados** | `ibge-calendar` | Calendário Econômico Oficial (BR) | Dados Abertos Governo Federal (Decreto nº 8.777/2016) | Não | Sim | Sim | `Fonte: IBGE — Serviço de Dados (Calendário Oficial)` | PostgreSQL + Redis (2h) |

---

## 2. Provedores com Adapter Implementado sob Feature Flag / Governança de Licença

| Provedor | Slug | Domínio | Estado Padrão | Bloqueio Real / Requisito | Variáveis de Configuração |
| --- | --- | --- | --- | --- | --- |
| **CoinGecko API** | `coingecko` | Criptomoedas | `CredentialRequired` | Plano Demo gratuito exige chave `x-cg-demo-api-key` (10.000 créditos/mês) + atribuição obrigatória (`Data powered by CoinGecko`); redistribuição comercial em escala requer plano pago. | `Providers__CoinGecko__Enabled`, `Providers__CoinGecko__ApiKey` |
| **U.S. EIA API v2** | `eia` | Commodities Spot (WTI, Brent, Henry Hub) | `CredentialRequired` | Domínio público (Governo dos EUA), gratuito com chave de registro obrigatória e atribuição sem uso de logotipo. | `Providers__Eia__Enabled`, `Providers__Eia__ApiKey` |
| **brapi.dev** | `brapi` | Ações Brasileiras / B3 | `LicenseRestricted` | Plano gratuito proíbe redistribuição e exibição pública em portal de produção (1 req simultânea, 1 ativo/chamada); exige plano comercial + licenciamento B3. | `Providers__Brapi__Enabled`, `Providers__Brapi__ApiKey` |
| **Alpha Vantage** | `alpha-vantage` | Ações Internacionais | `LicenseRestricted` | EULA do plano gratuito (25 req/dia) proíbe exibição pública/redistribuição para terceiros; exige licença comercial (Nasdaq/FINRA/SEC). Twelve Data possui restrição equivalente no plano Basic. | `Providers__AlphaVantage__Enabled`, `Providers__AlphaVantage__ApiKey` |
| **Índices Oficiais (B3 / S&P / Nasdaq)** | `market-indices-licensed` | Índices de Mercado | `LicenseRestricted` | Sem fonte gratuita legalmente autorizada para exibição pública de IBOV, S&P 500, Dow Jones e Nasdaq. | Contrato de market data licenciado |

---

## 3. Consulta em Tempo de Execução

O estado operacional completo de todos os provedores pode ser consultado em:

- `GET /api/v1/providers`
