# Aurora FX 3.0 — Performance, Scalability, Resilience & Operational Security Report (Etapa 04)

Este documento registra a baseline técnica, metodologia reproduzível de testes de carga (`k6`), otimizações aplicadas (Back-end `.NET 10`, PostgreSQL 17, Redis 7.4 e Front-end React 19 / Vite 8), escalabilidade horizontal (`1` vs. `2` instâncias da API), resiliência operacional, observabilidade e segurança operacional homologados na Etapa 04.

> **Aviso metodológico:** todas as medições foram executadas em ambiente local controlado (Docker Desktop + WSL 2 em host único). Os resultados representam capacidade **comprovada localmente em laboratório**, não garantias de SLA em produção distribuída na nuvem.

---

## 1. Ambiente Testado e Recursos Disponíveis

- **Host:** 13th Gen Intel Core i5-13420H (`8C/12T`), `15,67 GB` RAM, Windows.
- **Docker Desktop:** Server `29.10.1` (`12` vCPUs, `7,593 GiB` RAM disponíveis aos containers).
- **Stack:** `.NET SDK 10.0.404`, `Node v24.14.1`, `npm 11.11.0`, `PostgreSQL 17-alpine`, `Redis 7.4-alpine`, `Nginx 1.27-alpine` (unprivileged), `Grafana k6 0.54.0` (`grafana/k6:0.54.0`).
- **Volume de dados preservado (`aurora_postgres_data`):** `297` taxas de câmbio, `1.563` indicadores econômicos, `1.610` observações de commodities, `71` eventos de calendário, `24` moedas, `11` snapshots Coin Metrics (`0` CoinGecko).

---

## 2. Metodologia de Testes de Carga (`tests/performance/aurora-load.js`)

A suíte consolidada em [aurora-load.js](../../tests/performance/aurora-load.js) atinge **exclusivamente** instâncias locais da API (`BASE_URLS=http://api:8080` ou `http://api:8080,http://api-2:8080` na rede interna `aurora-fx_aurora_internal`), com **zero tráfego enviado a provedores externos**:

- **Isolamento de fontes externas na camada de transporte:** além de `AURORA_INGESTION_ENABLED=false`, os benchmarks operam com `AURORA_EXTERNAL_PROVIDERS_DISABLED=true`, ativando `ExternalCallIsolationHandler` nos `HttpClient`s de provedores para bloquear qualquer chamada de saída mesmo em cache misses (verificado por sonda em intervalo não cacheado: `history_len=0`, zero sockets externos abertos, zero `5xx`).
- **Diferenciação explícita entre capacidade interna e rate limiting padrão:**
  - **Rate limiting padrão (`SCENARIO=ratelimit`):** `5 VUs`, `80` iterações compartilhadas, `RateLimiting__PermitLimit=60` / `60s`. Valida que o limitador distribuído em Redis aceita exatamente `60` requisições (`HTTP 200`) e rejeita `20` com `HTTP 429` + `Retry-After` mesmo distribuídas entre `api` e `api-2`.
  - **Capacidade interna isolada (`SCENARIO=full`, duração total `115 s` + graceful stop):**
    - `smoke_warmup`: `2 VUs` por `10 s` (`0–10 s`).
    - `progressive_and_sustained`: ramp `5 → 15 → 25 VUs` (`35 s`) + **carga sustentada `25 VUs` por `30 s`** (`10–75 s`).
    - `controlled_stress_spike_recovery`: stress `50 VUs` (`15 s`) → pico `75 VUs` (`10 s`) → recuperação `10 VUs` (`15 s`) (`75–115 s`).
    - `AURORA_RATE_LIMIT_PERMIT=500000` (mantendo o middleware de rate limiting ativo em Redis + fallback local sem cortes artificiais durante o teste de capacidade interna).
- **Throughput ≠ usuários simultâneos:** a carga sustentada validada é de `25 VUs` (com pico validado de `75 VUs` em `0%` de erros), gerando ~`1.292 req/s` no benchmark final de uma instância porque cada VU executa um lote de 16 endpoints por iteração com `sleep(0.25s)`.

### Comandos Reproduzíveis

```powershell
# 1. Rate limiting distribuído padrão (60 req/60s) em 2 instâncias (api + api-2)
.\scripts\Start-AuroraLocal.ps1 -Scale
docker run --rm --network aurora-fx_aurora_internal `
  -v "${PWD}\tests\performance:/scripts:ro" `
  -e BASE_URLS=http://api:8080,http://api-2:8080 -e SCENARIO=ratelimit `
  grafana/k6:0.54.0 run /scripts/aurora-load.js

# 2. Benchmark isolado de capacidade interna (1 vs. 2 instâncias, zero chamadas externas)
$env:AURORA_RATE_LIMIT_PERMIT = "500000"
$env:AURORA_INGESTION_ENABLED = "false"
$env:AURORA_EXTERNAL_PROVIDERS_DISABLED = "true"
.\scripts\Start-AuroraLocal.ps1 -Scale

# 1 instância
docker run --rm --network aurora-fx_aurora_internal `
  -v "${PWD}\tests\performance:/scripts:ro" `
  -e BASE_URLS=http://api:8080 -e SCENARIO=full `
  grafana/k6:0.54.0 run /scripts/aurora-load.js

# 2 instâncias
docker run --rm --network aurora-fx_aurora_internal `
  -v "${PWD}\tests\performance:/scripts:ro" `
  -e BASE_URLS=http://api:8080,http://api-2:8080 -e SCENARIO=full `
  grafana/k6:0.54.0 run /scripts/aurora-load.js

# 3. Restaurar stack padrão (1 instância, 60 req/60s, ingestão ativa, provedores externos normais)
docker rm -f aurora-fx-api-2-1
Remove-Item Env:AURORA_RATE_LIMIT_PERMIT, Env:AURORA_INGESTION_ENABLED, Env:AURORA_EXTERNAL_PROVIDERS_DISABLED
.\scripts\Start-AuroraLocal.ps1
```

---

## 3. Resultado Comparativo Consolidado (`SCENARIO=full`, 1 instância)

> **Nota de comparabilidade:** nos ensaios iniciais da Etapa 04 (`AURORA_RATE_LIMIT_PERMIT=100000`), respostas `HTTP 429` ocorridas na segunda janela de 60 s não reprovavam o cenário geral. Após a correção em `aurora-load.js` (`aurora_http_429_unexpected == 0` e contagem explícita de `aurora_successful_reqs`), as execuções finais abaixo foram homologadas sob `AURORA_RATE_LIMIT_PERMIT=500000` com `0` HTTP `429` inesperados, `0` HTTP `5xx` e `100,00%` de checks financeiros. A reprovação automática sob throttling inesperado foi comprovada em teste controlado (`SCENARIO=smoke` contra `60/60s`: `exit code 99`, `aurora_unexpected_error_rate = 96,46%`, `checks = 3,53%`).

| Métrica | Beta 1 Original | Prompt 01 | Resultado Final Corrigido (Redis RL único + Isolamento) | Variação vs. Beta 1 | Estado |
| :--- | ---: | ---: | ---: | ---: | :---: |
| **Throughput Total (`http_reqs/s`)** | `1.139,43 req/s` (`139.212` reqs) | `1.301,13 req/s` (`153.228` reqs) | `1.292,06 req/s` (`150.764` reqs) | `+13,4%` descritivo (não equivalente) | APROVADO no cenário final |
| **Throughput Bem-Sucedido (`aurora_successful_reqs/s`)** | n/d (métrica adicionada na PR #26) | n/d | `1.291,96 req/s` (`150.752` reqs) | — | APROVADO |
| **Latência Global `p50`** | `4,71 ms` | `2,91 ms` | `3,17 ms` | **`-32,7%`** | APROVADO |
| **Latência Global `p95`** | `17,65 ms` | `12,54 ms` | `13,04 ms` | **`-26,1%`** | APROVADO |
| **Latência Global `p99`** | `27,28 ms` | `19,46 ms` | `20,23 ms` | **`-25,8%`** | APROVADO |
| **Latência Máxima (`max`)** | `2.510 ms` | `1.330 ms` | `809,50 ms` | **`-67,7%`** | APROVADO |
| **Câmbio / Conversão (`p95`)** | `13,62 ms` | `9,67 ms` | `10,82 ms` | **`-20,6%`** | APROVADO |
| **Catálogos (`p95`)** | `14,07 ms` | `8,35 ms` | `9,41 ms` | **`-33,1%`** | APROVADO |
| **Séries Históricas (`p95`)** | `17,26 ms` | `14,04 ms` | `13,70 ms` | **`-20,6%`** | APROVADO |
| **Calculadoras Decimais (`p95`)** | `13,77 ms` | `12,34 ms` | `12,47 ms` | **`-9,4%`** | APROVADO |
| **Governança `/providers` (`p95`)** | `21,22 ms` | `4,47 ms` | `6,57 ms` | **`-69,0%`** | APROVADO |
| **Busca Global `/assets/search` (`p95`)** | `30,70 ms` | `21,46 ms` | `23,11 ms` | **`-24,7%`** | APROVADO |
| **HTTP `429` Inesperados / HTTP `5xx`** | `4.458` (cap 100k) / `0` | n/a / `0` | **`0` / `0`** (`0,00%` erros) | `0` | APROVADO |
| **Checks Semânticos Financeiros** | `100%` (`134.742`) | `100%` (`142.512`) | `100%` (`150.752/150.752`) | Mantido (`100%`) | APROVADO |
| **PostgreSQL Seq Scans sob carga** | `+83.922` | `+23` | `+23` (cacheado) | **`-99,97%`** | APROVADO |
| **Memória API (`média / pico`)** | `229,8 MiB` (pós) | `157,0 MiB` (pós) | `121,8 MiB` / `145,3 MiB` | **`-36,8%`** (pico) | APROVADO |
| **CPU API (`média / pico`, 12 vCPU)** | n/a | n/a | `219,8%` / `445,7%` | Estável | APROVADO |
| **Bundle JS inicial (`index.js`)** | `712,82 kB` (`215,71 kB` gz) | `76,74 kB` (`23,78 kB` gz) | `76,81 kB` (`23,81 kB` gz) | **`-89,2%`** | APROVADO |
| **Front-end `/` `CLS` (lab)** | `0,6992` | `0,1300` | **`0,0408`** | **`-94,2%`** | APROVADO (`<= 0,10`) |
| **Demais 5 rotas `CLS` (lab)** | `0,3695–0,6510` | `0,0033–0,0674` | **`0,0023–0,0710`** | **`-80,8%` a `-99,6%`** | APROVADO (`<= 0,10`) |

---

## 4. Escalabilidade Horizontal (`1` vs. `2` Instâncias da API)

Executado sob configuração idêntica (`SCENARIO=full`, `2→25→50→75→10 VUs`, `115 s`, `AURORA_RATE_LIMIT_PERMIT=500000`, `AURORA_INGESTION_ENABLED=false`, `AURORA_EXTERNAL_PROVIDERS_DISABLED=true`, `Maximum Pool Size=30` por instância):

| Métrica | 1 Instância (`api-1`) | 2 Instâncias (`api-1` + `api-2`) | Variação / Observação |
| :--- | ---: | ---: | :--- |
| **VUs (sustentado / pico)** | `25` / `75` | `25` / `75` | Perfil idêntico |
| **Throughput total (`http_reqs/s`)** | `1.292,06 req/s` (`150.764` reqs) | `1.229,54 req/s` (`143.720` reqs) | `0,95x` (carga closed-loop VU-paced em host único compartilhado) |
| **Throughput bem-sucedido (`aurora_successful_reqs/s`)** | `1.291,96 req/s` (`150.752` reqs) | `1.229,33 req/s` (`143.696` reqs) | `100,00%` checks financeiros válidos |
| **Throughput por instância** | `1.292,06 req/s` | `~614,77 req/s` cada | Balanceamento 50/50 round-robin |
| **Latência `p50` / `p95` / `p99`** | `3,17` / `13,04` / `20,23 ms` | `3,78` / `15,91` / `26,29 ms` | `+2,87 ms` em `p95` (contenção de CPU/rede no mesmo host) |
| **HTTP `429` inesperados / HTTP `5xx`** | `0` / `0` | `0` / `0` | `0,00%` erros inesperados |
| **CPU por instância (`média / pico`)** | `219,8%` / `445,70%` | `api-1`: `126,8%` / `260,09%`<br>`api-2`: `127,8%` / `235,71%` | **Redução de `-41,6%` a `-47,1%` no pico de CPU por réplica** |
| **Memória por instância (`média / pico`)** | `121,8` / `145,3 MiB` | `api-1`: `122,3` / `129,1 MiB`<br>`api-2`: `126,6` / `162,6 MiB` | Sem OOM ou crescimento descontrolado |
| **Conexões PostgreSQL (pico)** | `18` | `34` | Abaixo do teto combinado (`60`) e de `max_connections` (`100`) |
| **Redis evictions / eficiência** | `0` evictions | `0` evictions | Cache e rate-limit compartilhados entre réplicas |
| **Failover de réplica (`stop api-2`)** | — | `5/5` HTTP `200` contínuos em `api-1` | Zero interrupção na instância remanescente |

### Coordenação entre Instâncias

- **Ingestão agendada:** exclusão mútua distribuída via `pg_try_advisory_xact_lock(hashtext(jobKey))` em `EfFinancialDataStore.TryExecuteWithIngestionLeaseAsync`, complementada por janela de cooldown de `2 min` sobre `ingestion_runs` (`Status='Succeeded'`) para impedir reexecução consecutiva entre réplicas com timers defasados; upserts idempotentes protegidos por índices únicos (garantia de exclusão concorrente + processamento idempotente, não *exactly-once* estrito).
- **Migrations:** executadas uma única vez pelo serviço dedicado `migrator` (`--migrate-only`, `restart: "no"`) antes da subida das réplicas da API (`condition: service_completed_successfully`).
- **Rate limiting distribuído (autoridade única):** middleware atômico em Redis (`INCR` + `EXPIRE` via Lua) particionado exclusivamente por `Connection.RemoteIpAddress` (ignora `X-Forwarded-For` não confiável), validado com `60` HTTP `200` + `20` HTTP `429` esperados (`0` inesperados) em 80 requisições divididas entre `api-1` e `api-2`. Quando Redis avalia e admite a requisição, a política local `PublicApi` aplica `GetNoLimiter` (evitando dupla contagem e `429` indevidos em transições de janela). Exclusivamente em falha/indisponibilidade do Redis, o `UseRateLimiter()` local assume como fallback (`60/60s` por instância) — **limitação conhecida:** durante uma indisponibilidade do Redis em topologia com `N` réplicas, cada réplica impõe `60 req/60s` de forma independente (teto efetivo temporário de até `N × 60 req/60s` até a reconexão do Redis).
- **Governança de provedores:** snapshot de evidências persistidas no PostgreSQL cacheado por `30 s` por instância (consistência eventual ≤ `30 s` entre réplicas).

---

## 5. Resiliência Operacional (Fase 4.7)

| Cenário | Comportamento Validado | Recuperação |
| :--- | :--- | :---: |
| **Provedor externo indisponível / timeout / HTTP 429 / 5xx** | Pipeline Polly (`AttemptTimeout` 6–20s, `TotalTimeout` 15–60s, `MaxRetryAttempts=2` com backoff exponencial + jitter + `ShouldRetryAfterHeader=true`, `CircuitBreaker` 60%/8 req/20s, `ConcurrencyLimiter=8`); fallback autorizado sem dados fictícios | Automática (`20 s` half-open) |
| **Redis temporariamente indisponível (`docker pause`)** | `/api/v1/currencies` mantém `HTTP 200` via PostgreSQL + fallback automático para rate limiter local; `aurora.fallback.used` registrado | `0,33 s` após `unpause` |
| **PostgreSQL temporariamente indisponível (`docker pause`)** | Falha controlada sem corrupção de dados; após restauração, todas as contagens permanecem íntegras | `0,31 s` após `unpause` |
| **Interrupção de réplica (`docker stop api-2`)** | `api-1` continua atendendo `5/5` HTTP `200` sem erro | Imediata (`0 s` na réplica ativa) |
| **Reinicialização da API (`docker restart api-1`)** | Reconexão automática a PostgreSQL e Redis; `/health/ready` retorna `HTTP 200` | `3,84 s` |
| **Concorrência & Cancelamento (`RefCountedGate`)** | Testes de estresse com 48 workers concorrentes, cancelamento em espera/produtor e exceções: `0` deadlocks, `0` `ObjectDisposedException`, `ActiveSingleFlightKeyCount == 0` | Imediata |

---

## 6. Observabilidade (Fase 4.8)

A API consolida OpenTelemetry nativo em `Program.cs` e `AuroraMetrics.cs` (`MeterName = "Aurora.FinancialPlatform"`, versão `3.0.0-beta.2`), sem duplicação de telemetria e com cardinalidade estritamente controlada (somente literais fixos em tags):

- **Métricas customizadas:** `aurora.cache.hits`, `aurora.cache.misses`, `aurora.cache.errors`, `aurora.provider.calls`, `aurora.provider.duration`, `aurora.ingestion.runs`, `aurora.ingestion.duration`, `aurora.ratelimit.rejected` (`scope=distributed|local_fallback`), `aurora.fallback.used` (`domain`, `reason`).
- **Métricas e traces de runtime/infra:** `AspNetCore`, `HttpClient` (com filtro de URLs sensíveis EIA/BEA), `System.Runtime` (GC, ThreadPool, CPU, working set) e `Npgsql` (pool de conexões e tempo de consulta PostgreSQL), correlacionados com logs JSON estruturados (`IncludeScopes=true`, `CorrelationId` / `TraceId`).
- **Coleta local reproduzível (sem stack paga/permanente):**
  ```powershell
  dotnet-counters monitor --process-id <PID> --counters Aurora.FinancialPlatform,System.Runtime,Npgsql,Microsoft.AspNetCore.Hosting
  ```

---

## 7. Limitações Conhecidas

- **Hardware único compartilhado:** os testes de `1` vs. `2` instâncias compartilham os mesmos 12 vCPUs do WSL 2 com k6, PostgreSQL e Redis; o ganho demonstrado localmente é de redução de `-41%` a `-47%` no pico de CPU por réplica e alta disponibilidade de réplica, não de `2x` throughput linear (que exige nós computacionais independentes e carga open-loop).
- **Proxy reverso em produção:** o rate limiter utiliza `Connection.RemoteIpAddress` diretamente por segurança contra spoofing de `X-Forwarded-For`; em produção atrás de reverse proxy/CDN confiável, deve-se configurar `ForwardedHeadersMiddleware` restrito aos IPs conhecidos do proxy/ingress.
- **Widgets TradingView:** os iframes oficiais de exibição (`/markets/*`) são carregados sob demanda (`IntersectionObserver` + `requestIdleCallback`), permanecendo fora do controle do bundle Aurora FX.
