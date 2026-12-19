# Arquitetura de Produção Cloud — Meridian

Este documento descreve a topologia pública em produção do **Meridian — Global Financial Intelligence**, sua matriz de configuração, pipeline CI/CD autenticado via OIDC, limites operacionais dos planos gratuitos, procedimentos de backup/recuperação e checklist de monitoramento.

---

## 1. Topologia de produção

Todos os serviços de dados e API estão co-localizados na região de São Paulo (`brazilsouth` / `sa-east-1`) para minimizar latência, mantendo custo recorrente de **R$ 0,00/mês**.

| Camada | Serviço / Plano | Região | Endereço público | Função |
| --- | --- | --- | --- | --- |
| Front-end estático | Vercel (Hobby) | CDN global | `https://meridian-gfi.vercel.app` | SPA React 19 / Vite 8, CSP e HSTS (`aurora-currency-converter.vercel.app` redireciona com `308`) |
| Back-end API | Azure App Service Linux (`F1` / Free) | Brazil South | `https://meridian-gfi-api.azurewebsites.net` | ASP.NET Core `.NET 10`, TLS `1.2+`, `httpsOnly`, FTPS desabilitado, HTTP/2 |
| Banco relacional | Neon PostgreSQL 18 (Free) | AWS `sa-east-1` | Endpoint pooled (runtime) / direto (migrations) | Persistência financeira com TLS (`sslmode=require`) e `channel_binding=require` |
| Cache / Rate limit | Upstash Redis (Free, TLS) | AWS `sa-east-1` | Protocolo nativo `rediss://` | Cache de respostas JSON e rate limiting distribuído (Lua `INCR` + `EXPIRE`) |

### Isolamento de recursos
- No Azure, o projeto utiliza exclusivamente o Resource Group `meridian-rg` (`meridian-plan`, `meridian-gfi-api`, `meridian-github-oidc`), isolado dos demais projetos da assinatura.
- O ambiente local (Docker Compose com PostgreSQL 17 e Redis 7.4) permanece completamente independente da produção.

---

## 2. Matriz de configuração de ambientes

Apenas nomes e finalidades são documentados; nenhum valor sensível é armazenado no repositório.

### Vercel (Front-end)

| Variável | Escopo | Finalidade |
| --- | --- | --- |
| `VITE_SITE_URL` | Production, Preview, Development | Origem canônica para tags `<link rel="canonical">` e SEO (`https://meridian-gfi.vercel.app`) |
| `VITE_PLATFORM_API_URL` | **Production apenas** | Base HTTPS da API (`https://meridian-gfi-api.azurewebsites.net`). Não definida em Preview/Development para evitar tráfego acidental contra produção |

### Azure App Service (Back-end)

| Chave | Finalidade |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Production` (desabilita OpenAPI público `/openapi/v1.json`) |
| `ConnectionStrings__AuroraDb` | URI pooled do Neon PostgreSQL (`NoResetOnClose=true`, `MaxAutoPrepare=0`, `MaxPoolSize<=10`) |
| `ConnectionStrings__Redis` | URI TLS nativa do Upstash (`rediss://`, `KeepAlive=120`, `AbortOnConnectFail=false`) |
| `Cors__AllowedOrigins__0` | `https://meridian-gfi.vercel.app` |
| `Networking__TrustForwardedHeaders` | `true` (habilita `X-Forwarded-For` / `X-Forwarded-Proto` com `ForwardLimit=1` atrás do proxy do App Service) |
| `RateLimiting__PermitLimit` / `WindowSeconds` | `60` requisições por janela de `60` segundos por IP |
| `Ingestion__Enabled` / `IntervalMinutes` / `InitialDelaySeconds` | `true` / `120` min / `30` s (reduz consumo de CPU no plano F1 e disputa no cold start) |
| `Providers__Eia__*`, `Providers__Bls__*`, `Providers__Bea__*` | Provedores públicos oficiais com chave gratuita registrada |
| `Providers__CoinGecko__Enabled` | `false` (bloqueado por licenciamento; nenhuma chave configurada) |
| `Providers__Brapi__Enabled`, `Providers__AlphaVantage__Enabled` | `false` (bloqueados por licenciamento) |
| `DOTNET_EnableDiagnostics` / `WEBSITE_RUN_FROM_PACKAGE` | `0` / `1` |

---

## 3. Pipeline CI/CD e rastreabilidade

- **Validação contínua:** `frontend-ci.yml`, `backend-ci.yml` (build `Release`, testes unitários, arquitetura e integração via Testcontainers, auditoria NuGet e build Docker) e `security.yml` (Gitleaks, `npm audit`, CodeQL JS/TS e C#).
- **Deploy automatizado do back-end:** [`backend-deploy.yml`](../../.github/workflows/backend-deploy.yml).
  - Disparado automaticamente apenas após conclusão com sucesso de `CI (Back-end & Containers)` na branch `main` (ou manualmente via `workflow_dispatch` para redeploy/rollback).
  - Autenticação **sem segredos de longa duração** via **GitHub OIDC** e User-Assigned Managed Identity (`meridian-github-oidc`) com role mínima `Website Contributor` restrita ao recurso `meridian-gfi-api`.
  - Concorrência serializada (`cancel-in-progress: false`) para impedir deployments simultâneos.
  - Grava `build-commit.txt` no pacote publicado e registra o SHA completo e os resultados de `/health/live` e `/health/ready` no `$GITHUB_STEP_SUMMARY`.
  - As credenciais `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` e `AZURE_SUBSCRIPTION_ID` são mantidas exclusivamente nos Secrets do repositório GitHub.

### Procedimento de rollback
1. Identificar o commit estável anterior em `main` (`git log --oneline -n 10`).
2. Acionar o workflow **Deploy Back-end (Azure)** via `workflow_dispatch` informando o SHA/ref desejado no campo `ref` (ou executar `az webapp deploy --resource-group meridian-rg --name meridian-gfi-api --src-path <pacote.zip> --type zip`).
3. Confirmar `/health/live` (`200`), `/health/ready` (`200`, `database: Ready`) e `Cors` para `https://meridian-gfi.vercel.app`.
4. Para rollback do front-end, promover o deployment anterior saudável no painel ou CLI da Vercel (`vercel promote <deployment-url>`).

---

## 4. Segurança e resiliência

- **Transporte e headers:** redirecionamento `HTTP → HTTPS` (`301`), HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Content-Security-Policy` (`default-src 'none'; frame-ancestors 'none'` na API e diretivas estritas na Vercel) e `X-Correlation-ID`.
- **Superfície mínima:** sem header `Server`, limite de corpo `64 KB`, `/openapi/v1.json` retorna `404` em produção e não existem endpoints administrativos públicos.
- **Rate limiting distribuído e política de eviction:**
  - O middleware em `Program.cs` usa script Lua atômico (`INCR` + `EXPIRE`) no Upstash Redis por IP (`Connection.RemoteIpAddress`, já resolvido por `UseForwardedHeaders` com `ForwardLimit=1`).
  - O Upstash gerencia `maxmemory_policy: optimistic-volatile`. Sob pressão extrema de memória, chaves com TTL (incluindo contadores de rate limit) podem ser despejadas antecipadamente. Caso isso ocorra ou o Redis fique temporariamente indisponível, o middleware degrada automaticamente para o rate limiter local em memória do ASP.NET Core sem interromper requisições legítimas nem permitir erro `500`.
  - O uso atual do cache é de apenas algumas dezenas de KB frente aos `64 MB` reportados por `INFO memory`, mantendo risco operacional baixo.

---

## 5. Limites gratuitos, ingestão e limitações conhecidas

| Recurso | Limite gratuito principal | Impacto operacional |
| --- | --- | --- |
| **Azure App Service Linux F1** | `60 min` CPU/dia, `1 GB` RAM compartilhada, sem *Always On* | Suspensão automática por inatividade e cold start na primeira requisição. **Não** são usadas requisições artificiais para manter o processo ativo. |
| **Neon Free (PostgreSQL 18)** | `512 MB` armazenamento, *scale-to-zero* em inatividade, cota mensal de compute-hours | Latência adicional no primeiro acesso após suspensão; pooler limitado a `MaxPoolSize=10`. |
| **Upstash Free (Redis TLS)** | `64 MB` reportados em `INFO memory` (`250 MB` no console), cota mensal de comandos e tráfego | `KeepAlive=120` reduz PINGs ociosos; falha de cache nunca bloqueia leitura do PostgreSQL. |
| **Ingestão (`ScheduledIngestionHostedService`)** | Intervalo de `120 min`, atraso inicial de `30 s` | Não garante atualização contínua enquanto o worker F1 estiver suspenso; a freshness reflete sempre a data real da última observação persistida. |
| **Provedores públicos** | `ecb-data`, `world-bank`, etc. | Janelas vazias (`200 OK` sem corpo ou `404`) em períodos sem mudança de taxa (como o BCE entre reuniões) são tratadas como estado `"empty"` válido — não como falha nem indisponibilidade — preservando a série persistida. |
| **Provedores restritos por licença** | `coingecko`, `brapi`, `alpha-vantage`, índices proprietários | Permanecem desabilitados (`LicenseRestricted`) com zero chamadas programáticas. |

---

## 6. Backup e recuperação

- **Migrations:** executadas exclusivamente pela conexão direta (`NeonDirect`) usando `--migrate-only`:
  ```powershell
  $env:ConnectionStrings__AuroraDb = "<neon-direct-uri>"
  dotnet run --project backend/src/Aurora.Api/Aurora.Api.csproj -c Release -- --migrate-only
  ```
- **Backup lógico (`pg_dump` em formato customizado):**
  ```bash
  pg_dump "$PG_URI" -Fc -f meridian_backup_YYYYMMDD.dump
  pg_restore -l meridian_backup_YYYYMMDD.dump
  ```
  Backups locais são gravados fora do repositório em `%LOCALAPPDATA%\AuroraFX\Backups\`.
- **Teste de recuperação (não destrutivo):** restaurar o arquivo `.dump` em um banco temporário isolado (`aurora_fx_restore_verify`), comparar contagens (`currencies`, `providers`, `exchange_rates`, `economic_indicators`, `commodity_observations`, `economic_calendar_events`, `market_asset_snapshots`) e remover o banco temporário em seguida.

---

## 7. Monitoramento gratuito

Sem contratação de Application Insights pago ou serviços externos tarifados:

- **Disponibilidade e saúde:** `/health/live` (processo) e `/health/ready` (conectividade real Neon + Upstash).
- **Azure Portal / CLI:** métricas nativas gratuitas (`CPU Time`, `Memory Working Set`, `Http 5xx`, `Response Time`) e `az webapp log tail --name meridian-gfi-api --resource-group meridian-rg`.
- **Neon Console:** acompanhar tamanho em disco (`12 MB` pós-carga inicial) e compute-hours mensais.
- **Upstash Console:** acompanhar comandos/dia, tráfego mensal, hit rate e memória (`INFO memory`).
- **Governança de provedores:** `/api/v1/providers` expõe `healthStatus`, `freshnessState` e `lastValidObservationDate` sem expor credenciais.
