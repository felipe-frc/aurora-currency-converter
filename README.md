[![CI (Front-end)](https://github.com/felipe-frc/aurora-currency-converter/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/felipe-frc/aurora-currency-converter/actions/workflows/frontend-ci.yml)
[![CI (Back-end & Containers)](https://github.com/felipe-frc/aurora-currency-converter/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/felipe-frc/aurora-currency-converter/actions/workflows/backend-ci.yml)
[![Security](https://github.com/felipe-frc/aurora-currency-converter/actions/workflows/security.yml/badge.svg)](https://github.com/felipe-frc/aurora-currency-converter/actions/workflows/security.yml)
![Version](https://img.shields.io/badge/version-3.0.0--beta.2-orange)
![License](https://img.shields.io/badge/license-MIT-green)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![.NET](https://img.shields.io/badge/.NET-10%20LTS-512BD4?logo=dotnet&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![Tests](https://img.shields.io/badge/tests-Vitest%20%2B%20xUnit-yellow)
![E2E](https://img.shields.io/badge/E2E-Playwright-2EAD33?logo=playwright&logoColor=white)
![Deploy](https://img.shields.io/badge/front--end-Vercel-black?logo=vercel)

# 💱 Aurora FX 3.0 (Aurora Currency Converter)

Plataforma full stack de inteligência financeira em evolução incremental a partir do **Aurora Currency Converter**. A versão **`v3.0.0-beta.2`** consolida o portal financeiro homologado, a arquitetura modular, o desempenho, a escalabilidade horizontal local e a resiliência operacional combinando **React 19 + TypeScript + Vite 8** no front-end com um **Monólito Modular em ASP.NET Core 10 LTS**, **PostgreSQL**, **Redis** e **Docker Compose** no back-end.

> **Status atual de publicação:** o front-end está publicado na **Vercel** operando em modo transicional compatível; o back-end `.NET 10` + PostgreSQL + Redis está implementado, validado em CI (Testcontainers + Docker Compose) e pronto para execução local, **ainda sem deploy em nuvem em produção** (previsto nas próximas etapas).

> Revisão técnica de 2026-12-03: minério corrigido para `USD/dmt`; renda fixa e comparador com datas efetivas, IOF e IR por lote; IPCA exige todos os meses publicados; CoinGecko Demo permanece bloqueado por licenciamento (`LicenseRestricted`), e o módulo programático de criptomoedas foi recuperado com a **Coin Metrics Community API** (**CC BY-NC 4.0**, sem chave, 11 ativos com `PriceUSD`, `volume_reported_spot_usd_1d`, `CapMrktCurUSD` quando disponível e histórico diário de 30/90/365 dias), preservando os widgets TradingView. Evidências e limitações na matriz financeira.

---

## 🌐 Acesse o Projeto

🔗 **Deploy (Front-end):** [aurora-currency-converter.vercel.app](https://aurora-currency-converter.vercel.app/)

📂 **Repositório:** [github.com/felipe-frc/aurora-currency-converter](https://github.com/felipe-frc/aurora-currency-converter)

📐 **Documentação Arquitetural:** [Visão Geral (C4)](./docs/architecture/overview.md) · [Contratos `/api/v1`](./docs/architecture/api-contracts.md) · [Catálogo de Provedores](./docs/architecture/data-providers.md) · [Matriz de Validação Financeira](./docs/architecture/financial-validation-matrix.md) · [Desempenho & Escalabilidade](./docs/architecture/performance-baseline.md) · [ADRs](./docs/adr/)

---

## 📊 Escopo Atual vs. Evolução Planejada

| Categoria | Estado | Detalhes |
| :--- | :---: | :--- |
| **Portal Financeiro Full Stack (12 módulos em React 19 + TypeScript + `pt-BR`/`en-US` + Tema Claro/Escuro)** | **Implementado (Etapa 03 — Local / CI)** | Visão Geral, Câmbio (FX Studio + lote + histórico + CSV), Macroeconomia (32 séries), Commodities (18 séries), Calendário Internacional (6 fontes oficiais), 6 Calculadoras Decimais, Mercados (Ações BR/CVM DFP, Ações Globais/SEC EDGAR, Índices, Cripto/Coin Metrics CC BY-NC 4.0 + TradingView), Favoritos Locais, Busca Global e Governança de Fontes |
| **Monólito Modular `.NET 10 LTS` (`Domain`, `Application`, `Infrastructure`, `Api`)** | **Implementado (Local / CI)** | Engine financeira `decimal` 128-bit (direta, inversa, cruzada via pivô, lote até 25 itens e 6 calculadoras financeiras), modelo unificado de ativos (`AssetIdentifier`), RFC 9457 `ProblemDetails`, rate limiting, CORS, OpenAPI, OpenTelemetry e rastreamento real de saúde operacional por provedor |
| **Fontes Institucionais Oficiais e Gratuitas Autorizadas** | **Implementado (Local / CI)** | Sem chave: **Frankfurter v2 (ECB)**, **BCB (PTAX, SGS, IC-Br, Copom)**, **IBGE (SIDRA 5932 + Calendário)**, **ECB Data Portal**, **Eurostat (EA21)**, **BIS**, **World Bank (Open Data + Pink Sheet)**, **CVM Dados Abertos (Cadastro + DFP/ITR)**, **SEC EDGAR (XBRL)**, **Fed FOMC**, **Coin Metrics Community API (CC BY-NC 4.0)**. Com chave gratuita via secret store local DPAPI: **EIA v2**, **BLS v2**, **BEA NIPA** (`CoinGecko Demo` permanece bloqueado por licença) |
| **Persistência PostgreSQL + Cache Redis + Docker Compose + Secret Store DPAPI** | **Implementado (Local / CI)** | EF Core 10 com 4 migrations versionadas (`InitialCreate`, `AddFinancialIntelligenceModules`, `NormalizeFinancialUnitsAndScales`, `CorrectIronOreSpotUnit`), upserts idempotentes, cache Redis com single-flight, containers não-root isolados e scripts `Save-AuroraSecret.ps1` / `Start-AuroraLocal.ps1` (Windows DPAPI fora do repositório) |
| **Cotações REST próprias de Ações B3 / Globais / Índices Oficiais** | **Restrito por licença comercial** | `brapi.dev`, `Alpha Vantage` e feeds oficiais de bolsa permanecem marcados como `LicenseRestricted` sem violação de termos; exibição pública no front-end via widgets oficiais TradingView *(display-only)* + fundamentos oficiais CVM/SEC |
| **Desempenho, Escalabilidade Horizontal, Resiliência e Testes de Carga (`k6`)** | **Validado (Local)** | Suíte consolidada [`tests/performance/aurora-load.js`](./tests/performance/aurora-load.js), rate limiting distribuído via Redis com fallback local, coordenação de ingestão (`pg_try_advisory_xact_lock` + cooldown), escala horizontal via `Start-AuroraLocal.ps1 -Scale` (`compose.scale.yaml`), OpenTelemetry consolidado (`System.Runtime` + `Npgsql`) e relatório comparativo em [`performance-baseline.md`](./docs/architecture/performance-baseline.md) |
| **Deploy em nuvem do back-end** | **Planejado** | Previsto para a Etapa 05 do roadmap (front-end atual na Vercel opera em modo transicional) |

---

## 📌 Objetivo do Projeto

Este projeto foi desenvolvido com o objetivo de praticar e demonstrar conhecimentos em:

- Desenvolvimento front-end moderno com React e TypeScript;
- Arquitetura de componentes e separação de responsabilidades;
- Criação de custom hooks reutilizáveis;
- Gerenciamento de estado compartilhado com Context API;
- Internacionalização com suporte a `pt-BR` e `en-US`;
- Integração resiliente com API externa;
- Tratamento tipado de erros, timeout e cancelamento de requisições;
- Persistência e validação de dados no `localStorage`;
- Tema claro/escuro com persistência da preferência do usuário;
- Testes unitários e de integração com Vitest e Testing Library;
- Testes E2E com Playwright em Chromium;
- Mock de API externa em testes automatizados;
- Cobertura de testes com Vitest Coverage V8;
- Lint, verificação de tipos, testes e build automatizados;
- Integração contínua com GitHub Actions;
- Deploy automatizado com Vercel;
- Organização profissional de código e documentação para portfólio.

---

## ⭐ Destaques de Engenharia

- Lógica principal de conversão centralizada no custom hook `useCurrencyConverter`;
- Hook genérico `useLocalStorage` com validação dos dados persistidos;
- Camada de serviço dedicada para integração com a API de câmbio;
- Erros de integração modelados por códigos tipados e tratados de forma específica;
- Tratamento de `404`, `429`, respostas inválidas, taxa inválida e indisponibilidade de rede;
- Cancelamento de requisições concorrentes com `AbortController`;
- Timeout configurável para chamadas à API externa;
- Otimização para conversões entre a mesma moeda sem requisição desnecessária;
- Internacionalização própria com suporte a `pt-BR` e `en-US`;
- Context API para gerenciamento global de idioma e tema;
- Persistência de idioma, tema, favoritos e histórico no navegador;
- Testes unitários e de integração com Vitest e Testing Library;
- Testes E2E com Playwright executados em Chromium;
- API externa mockada também no fluxo E2E de conversão;
- Relatório HTML do Playwright com screenshot, vídeo e trace em cenários de falha;
- Cobertura de testes com provider V8 e thresholds mínimos;
- Pipeline de CI executando lint, type-check, cobertura, build e testes E2E;
- TypeScript utilizado para modelagem de domínio, contratos e estados da aplicação.

---

## 🚀 Funcionalidades

### 💱 Conversão

- Conversão de moedas com cotações atualizadas via API externa;
- Suporte a múltiplas moedas, incluindo BRL, USD, EUR, GBP, JPY, CAD, AUD, CHF, CNY e ARS;
- Inversão rápida entre moeda de origem e moeda de destino;
- Exibição de bandeiras para identificação visual das moedas;
- Resultado formatado com `Intl.NumberFormat`;
- Exibição da taxa de câmbio utilizada na conversão;
- Tratamento de erros de rede, resposta inválida, moeda não suportada e indisponibilidade da API.

### ⭐ Favoritos

- Marcação de pares de moedas como favoritos;
- Acesso rápido aos pares mais usados;
- Limite controlado de favoritos;
- Validação para impedir favoritos duplicados;
- Persistência dos favoritos no `localStorage`;
- Remoção individual de favoritos;
- Limpeza completa da lista de favoritos.

### 📊 Histórico

- Registro automático das conversões realizadas;
- Exibição do valor original, valor convertido, taxa utilizada e horário da operação;
- Histórico formatado com padrão brasileiro de data e hora;
- Limite controlado de registros;
- Persistência do histórico no `localStorage`;
- Limpeza completa do histórico.

### 🌗 Tema claro/escuro

- Alternância real entre tema claro e tema escuro;
- Botão visual para troca de tema;
- Persistência da preferência do usuário no `localStorage`;
- Aplicação das classes `dark` e `light` no `document.documentElement`;
- Tema claro com fundo suave, cards destacados, bordas visíveis e melhor contraste;
- Tema escuro mantendo a identidade visual neon/glassmorphism do projeto.

### 🌎 Internacionalização

- Interface disponível em português (`pt-BR`) e inglês (`en-US`);
- Troca de idioma em tempo de execução;
- Persistência do idioma selecionado no `localStorage`;
- Atualização do atributo `lang` do documento;
- Textos centralizados em `src/i18n/translations.ts`;
- Context API e hook `useLanguage` para consumo das traduções;
- Testes específicos para contexto, hook e `LanguageToggle`.

### 🎨 Interface

- Design moderno com glassmorphism, gradientes e elementos translúcidos;
- Layout responsivo para mobile e desktop;
- Selects customizados com Radix UI;
- Notificações toast com Sonner;
- Feedback visual para carregamento, erros e ações concluídas;
- Botões, cards, inputs e listas com foco em legibilidade e usabilidade.

### 🧪 Testes automatizados

- Testes de renderização da tela principal;
- Testes de conversão com API mockada;
- Testes de favoritos;
- Testes de carregamento de histórico salvo no `localStorage`;
- Testes de validação para valor inválido;
- Testes de tratamento de erro da API;
- Testes do service de câmbio;
- Testes do hook `useCurrencyConverter`;
- Testes do hook `useLocalStorage`;
- Testes dos helpers de formatação monetária;
- Testes dos hooks `useLanguage` e `useTheme`;
- Testes do `LanguageToggle`;
- Testes do `ThemeProvider`, `useTheme` e `ThemeToggle`;
- Testes E2E de carregamento, preenchimento, tema, idioma e conversão;
- Relatório de cobertura com Vitest Coverage V8;
- Execução automática dos testes no pipeline de CI.

---

## 🛠️ Tecnologias

| Camada                         | Tecnologia                                                            |
| ------------------------------ | --------------------------------------------------------------------- |
| **Front-end**                  | React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, Radix UI, Wouter, TanStack Query, TanStack Table, Zod, TradingView Lightweight Charts |
| **Back-end**                   | ASP.NET Core 10 LTS (Monólito Modular: Domain, Application, Infra, API) |
| **Persistência e Cache**       | PostgreSQL 17 (EF Core 10 / Npgsql) e Redis 7 (`StackExchange.Redis`) |
| **Resiliência e Observabilidade** | `Microsoft.Extensions.Http.Resilience` (Polly v8), OpenTelemetry, RFC 9457 |
| **Fontes Oficiais Integradas** | Frankfurter v2 (ECB), BCB (PTAX, SGS, IC-Br, Copom), IBGE (SIDRA + Calendário), ECB Data Portal, Eurostat, BIS, World Bank (Open Data + Pink Sheet), CVM (Cadastro + DFP/ITR), SEC EDGAR, Fed FOMC, Coin Metrics Community API (CC BY-NC 4.0) |
| **Provedores Gratuitos com Chave / Restritos** | Chave gratuita via DPAPI/env: EIA v2, BLS v2, BEA NIPA · Restritos comercialmente / licença: CoinGecko Demo, brapi.dev, Alpha Vantage, Índices REST |
| **Infraestrutura Local**       | Docker Compose (`postgres`, `redis`, `migrator`, `api`, `frontend`)   |
| **Testes Front-end**           | Vitest + Testing Library (`jsdom`, V8 Coverage) e Playwright (Chromium) |
| **Testes Back-end**            | xUnit, FsCheck (propriedades matemáticas), NetArchTest e Testcontainers |
| **Qualidade e Segurança**      | ESLint, Gitleaks, CodeQL (JS/TS + C#), `npm audit`, NuGet audit, Dependabot |
| **CI/CD e Deploy**             | GitHub Actions (7 checks obrigatórios na `main`) e Vercel (Front-end) |

---

## 🏗️ Estrutura do Projeto

```txt
aurora-currency-converter/
│
├── .github/
│   ├── workflows/
│   │   ├── backend-ci.yml               # Build, testes (.NET 10 + Testcontainers) e containers
│   │   ├── frontend-ci.yml              # Pipeline de validação do front-end e E2E
│   │   └── security.yml                 # Gitleaks, npm audit e CodeQL (JS/TS + C#)
│   └── dependabot.yml
│
├── backend/
│   ├── src/                             # Monólito modular .NET 10 (Domain, Application, Infrastructure, Api)
│   ├── tests/                           # UnitTests (FsCheck), ArchitectureTests e IntegrationTests (Testcontainers)
│   ├── AuroraFx.sln
│   └── Dockerfile
│
├── docs/
│   ├── adr/                             # Architecture Decision Records (ADRs)
│   ├── architecture/                    # Arquitetura C4, contratos /api/v1 e provedores
│   └── images/                          # Imagens utilizadas na documentação
│
├── frontend/
│   ├── e2e/                             # Fluxos E2E executados com Playwright
│   ├── src/                             # Componentes, contextos, hooks, services e testes
│   ├── .env.example                     # Exemplo de configuração de APIs do front-end
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── eslint.config.js
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── playwright.config.ts
│   ├── tsconfig.app.json
│   ├── tsconfig.json
│   ├── tsconfig.node.json
│   └── vite.config.ts
│
├── .editorconfig
├── .env.compose.example                 # Template de variáveis para Docker Compose local
├── .gitattributes
├── .gitignore
├── .nvmrc
├── compose.yaml                         # Orquestração local (PostgreSQL, Redis, Migrator, API, Frontend)
├── CONTRIBUTING.md
├── global.json                          # Pin do .NET 10 SDK
├── LICENSE
├── SECURITY.md
└── vercel.json                          # Configuração versionada de deploy monorepo e headers HTTP
```

---

## 📸 Interface do Sistema

### 🏠 Página Principal

Tela inicial do Aurora Currency Converter com o conversor centralizado, seleção de moedas com bandeiras, alternância de tema e acesso ao histórico e favoritos.

![Home](./docs/images/home.png)

---

### 🌙 Tema Escuro

Interface principal no tema escuro, mantendo a identidade visual neon/glassmorphism do projeto.

![Tema Escuro](./docs/images/dark-theme.png)

---

### ☀️ Tema Claro

Interface principal no tema claro, com contraste ajustado, cards destacados e melhor legibilidade.

![Tema Claro](./docs/images/light-theme.png)

---

### 💱 Conversão de Moedas

Resultado da conversão com cotação atualizada, exibição do par de moedas, taxa de câmbio utilizada e botão de inversão rápida.

![Conversão](./docs/images/conversion.png)

---

### 📊 Histórico de Conversões

Painel de histórico com o registro das conversões realizadas, incluindo par de moedas, valor convertido, taxa utilizada e horário da operação.

![Histórico](./docs/images/history.png)

---

## ⚙️ Como Executar o Projeto

### Pré-requisitos

- Node.js 24 LTS (versão de referência definida em `.nvmrc`);
- npm 11 ou superior;
- Git instalado.

---

### 1. Clone o repositório

```bash
git clone https://github.com/felipe-frc/aurora-currency-converter.git
```

---

### 2. Acesse a pasta do front-end

```bash
cd aurora-currency-converter/frontend
```

---

### 3. Instale as dependências

Para instalação reprodutível usando o `package-lock.json`:

```bash
npm ci
```

Ou, se preferir instalar de forma tradicional durante o desenvolvimento:

```bash
npm install
```

---

### 4. Configure as variáveis de ambiente

Crie um arquivo `.env` na raiz do projeto com base no arquivo `.env.example`.

No Windows:

```bash
copy .env.example .env
```

No Linux/macOS:

```bash
cp .env.example .env
```

O arquivo `frontend/.env` deve seguir `frontend/.env.example`:

```env
VITE_PLATFORM_API_URL=
VITE_EXCHANGE_API_URL=https://api.exchangerate-api.com/v4/latest
```

> Quando `VITE_PLATFORM_API_URL` está definida, o conversor consome o endpoint autoritativo `/api/v1/convert` da plataforma Aurora FX sem fallback silencioso. Enquanto vazia no modo transicional, utiliza a URL pública configurada em `VITE_EXCHANGE_API_URL`.

---

### 5. Execute o projeto em modo de desenvolvimento

```bash
npm run dev
```

Após iniciar, o terminal exibirá uma URL parecida com:

```txt
VITE ready in Xms
➜  Local:   http://localhost:5173/
```

Abra essa URL no navegador:

```txt
http://localhost:5173
```

---

### 6. Gere o build de produção

```bash
npm run build
```

---

### 7. Execute o lint

```bash
npm run lint
```

---

### 8. Execute a verificação de tipos

```bash
npm run type-check
```

---

### 9. Execute os testes com Vitest

Para executar os testes uma única vez:

```bash
npm run test:run
```

Para executar os testes em modo observação durante o desenvolvimento:

```bash
npm run test
```

Para executar os testes com relatório de cobertura:

```bash
npm run test:coverage
```

---

### 10. Execute os testes E2E com Playwright

Na primeira execução, instale o Chromium gerenciado pelo Playwright:

```bash
npx playwright install chromium
```

Execute os testes E2E:

```bash
npm run test:e2e
```

Para abrir a interface interativa do Playwright:

```bash
npm run test:e2e:ui
```

Para visualizar o último relatório HTML:

```bash
npm run test:e2e:report
```

---

## 🧪 Testes Automatizados

O projeto possui duas camadas complementares de testes: **Vitest + Testing Library** para testes unitários e de integração e **Playwright** para validação E2E em navegador.

### Vitest + Testing Library

A suíte utiliza **jsdom** e **Vitest Coverage V8** e cobre:

- Renderização da tela principal do conversor;
- Conversão de moedas com retorno de API mockado;
- Verificação das chamadas realizadas para a API de câmbio;
- Exibição do resultado e da taxa de câmbio;
- Registro de conversões no histórico;
- Salvamento e remoção de favoritos;
- Carregamento de dados persistidos no `localStorage`;
- Validação para impedir conversões com valor inválido;
- Tratamento de falhas da API;
- Service `fetchExchangeRate`, incluindo cenários de erro;
- Hook `useCurrencyConverter`;
- Hook `useLocalStorage`;
- Helpers `formatCurrency` e `formatExchangeRate`;
- `LanguageProvider`, hook `useLanguage` e `LanguageToggle`;
- `ThemeProvider`, hook `useTheme` e `ThemeToggle`.

A configuração está integrada ao Vite por meio do `vite.config.ts`. A pasta `e2e/` é excluída da descoberta do Vitest para manter a suíte unitária/integrada separada da suíte Playwright.

O relatório de cobertura pode ser gerado com:

```bash
npm run test:coverage
```

Os thresholds mínimos configurados são:

| Métrica    | Mínimo |
| ---------- | -----: |
| Lines      |    80% |
| Functions  |    75% |
| Statements |    80% |
| Branches   |    70% |

O diretório `coverage/` é gerado localmente e não deve ser versionado no repositório.

### Playwright E2E

Os testes E2E estão em `e2e/aurora.spec.ts` e são executados em **Chromium**.

A suíte valida os principais fluxos de ponta a ponta:

- Carregamento correto da aplicação;
- Preenchimento do valor da conversão;
- Troca entre tema claro e escuro;
- Troca de idioma;
- Conversão de moeda com resposta controlada da API por meio de mock de rede.

O fluxo de conversão E2E intercepta a chamada da API externa para tornar o teste determinístico e independente da disponibilidade ou da cotação real do serviço.

O `playwright.config.ts` também está configurado para:

- Executar testes em paralelo localmente;
- Utilizar uma única worker no CI;
- Fazer retries no ambiente de CI;
- Gerar trace na primeira repetição após falha;
- Capturar screenshot somente em falhas;
- Reter vídeo quando houver falha;
- Gerar relatório HTML em `playwright-report/`;
- Inicializar automaticamente o preview do Vite em `http://127.0.0.1:4173`.

Os diretórios `playwright-report/`, `test-results/` e `blob-report/` são artefatos locais e permanecem fora do versionamento.

---

## 🔁 CI/CD

O projeto possui pipeline de integração contínua com **GitHub Actions**.

A cada `push` ou `pull_request` para a branch `main`, o workflow executa:

```bash
npm ci
npm run lint
npm run type-check
npm run test:coverage
npm run build
npx playwright install --with-deps chromium
npx playwright test
```

Esse fluxo garante que lint, tipagem, testes unitários/integrados, thresholds de cobertura, build de produção e testes E2E estejam funcionando antes da validação do pipeline.

O workflow publica:

- O relatório de cobertura como artifact;
- O relatório HTML do Playwright como artifact, inclusive quando os testes E2E falham.

Além da validação de front-end, o repositório inclui o workflow de segurança (`security.yml`) com **Gitleaks**, auditoria de dependências (`npm audit --audit-level=high`) e **CodeQL**, além de atualizações automatizadas via **Dependabot** e políticas de governança em `CONTRIBUTING.md` e `SECURITY.md`.

Isso permite analisar evidências de falha diretamente pelo GitHub Actions sem versionar os diretórios gerados localmente.

---

## ⚠️ Observações

- A conversão em produção depende de uma API externa de câmbio;
- É necessário acesso à internet para o funcionamento completo da aplicação;
- Os valores exibidos refletem as cotações atualizadas fornecidas pela API externa;
- O histórico, favoritos, idioma e tema são persistidos no `localStorage`;
- A URL base da API pode ser configurada pela variável `VITE_EXCHANGE_API_URL`;
- O arquivo `.env.example` serve como modelo para configuração local do projeto;
- Os testes Vitest utilizam mocks para validar comportamentos sem depender da API externa em tempo real;
- O teste E2E de conversão também utiliza interceptação de rede para manter o cenário previsível;
- O Playwright utiliza Chromium gerenciado pela própria ferramenta, independentemente do navegador principal instalado pelo desenvolvedor;
- `coverage/`, `playwright-report/`, `test-results/` e `blob-report/` devem permanecer fora do versionamento.

---

## 🧠 Decisões de Desenvolvimento

### React + TypeScript

O uso de React com TypeScript garante tipagem estática em toda a aplicação, reduzindo erros em tempo de execução e tornando o código mais seguro, escalável e fácil de manter.

### Vite como bundler

O Vite foi adotado como ferramenta de build por oferecer tempo de inicialização rápido, suporte moderno a TypeScript e integração simples com Vitest.

### Tailwind CSS + Radix UI

A combinação de Tailwind CSS com Radix UI permite construir uma interface estilizada, responsiva e acessível. O Radix UI fornece a base comportamental dos componentes, enquanto o Tailwind concentra a estilização visual.

### Service resiliente para API de câmbio

A comunicação com a API externa foi separada em `exchangeService.ts`, isolando montagem de URL, chamada `fetch`, validação da resposta, timeout configurável, cancelamento com `AbortController` e classificação tipada de falhas.

O service diferencia cenários como moeda inexistente, rate limit, JSON inválido, moeda não suportada, taxa inválida, timeout e falha de rede. Essa separação reduz o acoplamento da interface e permite testar a integração de forma determinística.

### Hook `useLocalStorage`

A lógica de leitura, validação e escrita no `localStorage` foi extraída para um hook reutilizável, permitindo reaproveitamento em histórico, favoritos e futuras preferências da aplicação.

### Hook `useCurrencyConverter`

As regras de conversão, favoritos, histórico, cancelamento de requisições e mensagens de feedback foram centralizadas no hook `useCurrencyConverter`, reduzindo o acoplamento da `Home.tsx` e deixando a arquitetura da tela principal mais previsível para manutenção e evolução.

### Context API para tema claro/escuro

O tema claro/escuro foi implementado com Context API, persistência no `localStorage` e aplicação global das classes `dark` e `light` no `document.documentElement`.

A estrutura foi separada em `theme.ts`, `ThemeContext.tsx` e `useTheme.ts` para manter compatibilidade com Fast Refresh e evitar problemas no CI.

### Internacionalização com Context API

A internacionalização foi implementada sem acoplar textos diretamente aos componentes. As traduções ficam centralizadas em `src/i18n/translations.ts`, enquanto `LanguageContext` e `useLanguage` fornecem o idioma ativo e a função de tradução para a interface.

A preferência do usuário é persistida no `localStorage`, e o atributo `lang` do documento é atualizado de acordo com `pt-BR` ou `en-US`, mantendo a experiência consistente entre sessões.

### Formatação monetária com Intl

A formatação de valores e taxas foi extraída para helpers próprios usando `Intl.NumberFormat`, permitindo exibição mais profissional dos valores monetários no padrão brasileiro.

### ErrorBoundary

O componente `ErrorBoundary` captura erros em tempo de execução nos componentes React, exibindo uma tela amigável em vez de uma tela em branco.

### Variáveis de ambiente

A URL base da API de câmbio foi configurada por meio da variável `VITE_EXCHANGE_API_URL`, documentada no arquivo `.env.example`.

### Vitest + Testing Library

O Vitest foi escolhido por ter integração nativa com o ecossistema Vite. A Testing Library foi utilizada para testar a aplicação a partir da perspectiva do usuário, validando interações, elementos visíveis e comportamentos importantes.

### Playwright para testes E2E

O Playwright foi adicionado como segunda camada de validação para executar fluxos completos da aplicação em um navegador real automatizado.

A suíte utiliza Chromium gerenciado pelo Playwright e valida comportamentos que atravessam interface, estado e integração de rede. A chamada da API é interceptada no cenário de conversão para que o resultado seja reproduzível e não dependa de um serviço externo durante o teste.

O relatório HTML, traces, screenshots e vídeos facilitam a investigação de falhas tanto localmente quanto no GitHub Actions.

### Cobertura de testes

O projeto utiliza o provider `@vitest/coverage-v8` para gerar relatório de cobertura dos testes automatizados. Essa configuração permite acompanhar quais partes do código estão cobertas pelos testes, identificar pontos que podem receber novas validações e aplicar thresholds mínimos no pipeline para evitar regressões silenciosas.

### CI/CD com GitHub Actions

A pipeline automatiza instalação, lint, tipagem, cobertura, build e testes E2E, garantindo uma base mais segura para evolução do projeto.

Os relatórios de cobertura e Playwright são publicados como artifacts do workflow, permitindo consulta pelo GitHub Actions sem versionar os diretórios gerados.

### Deploy automatizado na Vercel

O deploy na Vercel é atualizado automaticamente a cada alteração enviada para a branch `main`, mantendo a versão publicada sincronizada com o repositório.

---

### Execução Full Stack Local (Docker Compose & Secret Store DPAPI)

Para subir toda a plataforma localmente (PostgreSQL 17, Redis 7, migrations automáticas, API `.NET 10` em `http://localhost:8080` e Front-end integrado em `http://localhost:3000`):

No **Windows (recomendado — credenciais cifradas com Windows DPAPI fora do repositório em `%LOCALAPPDATA%\AuroraFX\Secrets`)**:

```powershell
# Opcional: armazene credenciais locais cifradas via DPAPI (Postgres, CoinGecko, EIA, BLS, BEA)
.\scripts\Save-AuroraSecret.ps1 -Provider Postgres
.\scripts\Save-AuroraSecret.ps1 -Provider EIA
.\scripts\Save-AuroraSecret.ps1 -Provider BLS
.\scripts\Save-AuroraSecret.ps1 -Provider BEA
.\scripts\Save-AuroraSecret.ps1 -Provider CoinGecko

# Inicialize a stack completa sem gravar segredos em disco no repositório
.\scripts\Start-AuroraLocal.ps1 -Build
```

Em **Linux / macOS**:

```bash
cp .env.compose.example .env
# Defina AURORA_DB_PASSWORD (e chaves opcionais EIA/BLS/BEA/CoinGecko) no arquivo .env — nunca versione credenciais
docker compose up --build
```

Para executar a suíte completa de testes do back-end (requer `.NET 10 SDK` e Docker ativo para Testcontainers):

```bash
dotnet test backend/AuroraFx.sln --configuration Release
```

Para executar a homologação E2E ao vivo contra a stack Docker local (`http://localhost:3000`):

```powershell
cd frontend
$env:PLAYWRIGHT_BASE_URL="http://localhost:3000"
npx playwright test e2e/live-portal.spec.ts
```

---

## 🗺️ Roadmap — Evolução Aurora FX 3.0

| Etapa | Escopo | Estado |
| :---: | :--- | :---: |
| **Etapa 00** | Auditoria técnica integral, baseline de qualidade, segurança e análise financeira | **Concluída** |
| **Etapa 01** | Fundação de repositório, Node 24 LTS, type-check efetivo, CI endurecido, Gitleaks, CodeQL, Dependabot e governança (PR #1) | **Concluída** |
| **Etapa 02** | Monorepo full stack, Monólito Modular `.NET 10`, engine decimal, PostgreSQL, Redis, Frankfurter v2 + BCB PTAX/SGS, `/api/v1`, Docker Compose, Testcontainers e documentação C4/ADRs (PR #8) | **Concluída (`v3.0.0-alpha.1`)** |
| **Etapa 03** | Portal financeiro público completo (32 indicadores macro, 18 commodities, calendário internacional de 6 fontes, 6 calculadoras decimais, CVM DFP/ITR, SEC EDGAR, cripto via Coin Metrics Community API CC BY-NC 4.0 + TradingView, governança operacional e homologação E2E real — PR #24) | **Concluída e integrada (PR #24 — marco `v3.0.0-beta.1`)** |
| **Etapa 04** | Observabilidade avançada, testes de carga (`k6`), otimização de performance e hardening operacional | **Concluída e integrada (PR #26 — marco `v3.0.0-beta.2`)** |
| **Etapa 05** | Refinamento visual, deploy de produção do back-end em nuvem, fechamento de documentação final e lançamento estável `v3.0.0` | **Próxima etapa** |

---

## 🧾 Releases

### v3.0.0-beta.2 — Performance, Scalability & Resilience *(Pre-release)*

Marco da Etapa 04, integrada pela PR #26 após homologação automatizada e manual.

- Otimizações de acesso a dados e cache Redis, single-flight local autolimpante, compressão HTTP seletiva e pools de conexões limitados;
- Code splitting por rota: `index.js` de 712,82 para 76,81 kB; CLS inicial de 0,6992 para 0,0408 em laboratório;
- Rate limiting distribuído com autoridade Redis e fallback local, coordenação de ingestão via PostgreSQL e observabilidade OpenTelemetry;
- Suíte k6 reutilizável, isolamento de tráfego externo e reprovação de HTTP 429 inesperado;
- Benchmark final isolado em host único: 1.291,96 req/s válidas com uma instância e 1.229,33 com duas, p95 de 13,04/15,91 ms, 25 VUs sustentados e pico de 75; zero 429 inesperados e 5xx;
- Homologação reportada: 104 testes backend, 90 frontend, 10 E2E, oito verificações manuais complementares e sete quality gates obrigatórios aprovados na PR.

Limitações: capacidade de produção não demonstrada; o benchmark utiliza limite elevado exclusivamente no ambiente de teste, não o limite padrão 60/60s. A comparação de throughput com a Beta 1 não é estritamente equivalente. Duas réplicas no mesmo host não aumentaram o throughput. Fallback local por réplica e configuração de reverse proxy confiável devem ser tratados na produção. Consulte a [metodologia e evidências](./docs/architecture/performance-baseline.md).

Próxima etapa: refinamento visual e preparação para produção.

### v3.0.0-beta.1 — Financial Intelligence Portal *(Pre-release)*

Marco da Etapa 03, integrada pela PR #24 após homologação automatizada e manual em 03/12/2026.

- Portal financeiro com câmbio, 32 séries macroeconômicas, 18 séries de commodities, calendário econômico, seis calculadoras e fundamentos CVM/SEC;
- Tributação por lote, datas efetivas, precisão decimal e normalização de unidades;
- Coin Metrics Community API para 11 criptoativos, preços e volumes spot diários, capitalização disponível para sete ativos e históricos de 30/90/365 dias; uso não comercial com atribuição CC BY-NC 4.0, sem reativar CoinGecko;
- Validação da Etapa 03: 95 testes .NET, 89 testes frontend, dez E2E (seis determinísticos e quatro ao vivo), oito verificações manuais complementares e sete quality gates obrigatórios aprovados na PR;
- Limitações: dados de referência diários, capitalização ausente para quatro ativos, cotações tradicionais programáticas restritas por licença e eventual fallback de provedores. Backend validado localmente e em CI, ainda sem deploy em nuvem de produção.

Próxima etapa: escalabilidade, observabilidade e testes de carga.

### v3.0.0-alpha.1 — Financial Platform Core *(Pre-release)*

Marco inicial de pré-release que consolida as **Etapas 01 e 02** do Aurora FX 3.0 — representando a **fundação técnica full stack** da plataforma (não o lançamento estável definitivo).

Principais entregas:

- Fundação de segurança, governança e quality gates com Node.js 24 LTS, `type-check` efetivo, Gitleaks, CodeQL (JS/TS e C#), auditoria de dependências e Dependabot (PR #1);
- Reorganização definitiva em monorepo (`frontend/` + `backend/` + `docs/`) com `vercel.json` versionado;
- Monólito Modular em **ASP.NET Core 10 LTS** com engine financeira `decimal` 128-bit, ISO 4217 `minorUnits`, PostgreSQL + EF Core migrations, cache distribuído Redis e resiliência Polly v8 (PR #8);
- Integração real com fontes institucionais abertas sem chave (**Frankfurter v2**, **BCB PTAX** e **BCB SGS**);
- Orquestração local com Docker Compose, 62 testes Vitest + 5 Playwright + 28 testes .NET (Unit/FsCheck/NetArchTest/Testcontainers) e documentação arquitetural C4 + ADRs 0001–0004.

### v2.4.1 — Fechamento final, correções de UX e preparação para release **Latest**

Versão focada no fechamento final do projeto, com correções de usabilidade no seletor de moedas, organização de versionamento, sincronização do branch principal e revisão completa da base antes da nova tag.

Principais entregas:

- Correção definitiva da scrollbar visível no painel de moedas nos temas claro e escuro;
- Sincronização final do `main` com o GitHub antes da publicação;
- Revisão de validação completa com lint, tipagem, testes com cobertura e build;
- Atualização de metadados para a nova versão `2.4.1`;
- Preparação do projeto para criação manual da nova tag/release.

### v2.4.0 — Fechamento de arquitetura, i18n completo e hardening

Versão focada em consolidar o projeto como uma entrega final mais sólida, com internacionalização consistente em toda a interface, refatoração da lógica principal de conversão, tratamento de timeout/cancelamento na integração com a API e fortalecimento da cobertura de testes.

Principais entregas:

- Internacionalização completa de textos, rótulos, acessibilidade e formatação monetária;
- Localização das telas de erro e de rota não encontrada;
- Refatoração da regra principal para o hook `useCurrencyConverter`;
- Tratamento de timeout, cancelamento e falhas de rede no `exchangeService`;
- Otimização para conversões com o mesmo par de moedas sem chamada desnecessária à API;
- Ampliação da suíte automatizada para hooks, toggles e regras centrais de negócio;
- Cobertura automatizada com thresholds mínimos configurados no Vitest;
- Simplificação do workflow de CI para executar a suíte com cobertura em uma única etapa.

### v2.3.0 — Tema claro/escuro, refatoração e testes

Versão focada na implementação real de tema claro/escuro, com botão de alternância, persistência no `localStorage`, aplicação das classes `dark` e `light` no `document.documentElement` e ajustes visuais para melhorar contraste e legibilidade no tema claro.

Também inclui uma refatoração importante da página principal, com separação de responsabilidades em componentes, service, hook, helpers de formatação e testes específicos.

Principais entregas:

- Implementação real de tema claro/escuro;
- Criação do `ThemeToggle`;
- Criação e reorganização do contexto de tema;
- Persistência da preferência de tema no `localStorage`;
- Separação de tipos, dados, components, service, hooks e utils;
- Extração de `CurrencySelect`, `CurrencyResult`, `FavoritesList`, `HistoryList` e `FlagImage`;
- Criação do `exchangeService`;
- Criação do hook `useLocalStorage`;
- Criação dos helpers `formatCurrency` e `formatExchangeRate`;
- Melhoria de contraste do tema claro;
- Testes para tema, botão de tema, service, hook e formatação monetária;
- Ajustes nos testes da Home;
- Correção de estrutura para compatibilidade com Fast Refresh no CI.

### v2.2.0 — Testes automatizados e melhorias de confiabilidade

Versão focada na implementação da primeira camada de testes automatizados do projeto, com Vitest, Testing Library e ambiente `jsdom`.

Principais entregas:

- Configuração do Vitest;
- Configuração da Testing Library;
- Configuração do ambiente `jsdom`;
- Testes de renderização da tela principal;
- Testes de conversão com API mockada;
- Testes de favoritos;
- Testes de histórico salvo no `localStorage`;
- Testes de validação para valor inválido;
- Testes de tratamento de erro da API;
- Configuração do relatório de cobertura;
- Atualização do workflow do GitHub Actions para executar testes;
- Criação do `.env.example`;
- Documentação da variável `VITE_EXCHANGE_API_URL`.

### v2.1.0 — Limpeza estrutural e melhorias de manutenção

Versão focada em organização interna: remoção de arquivos e componentes não utilizados, correções de lint, ajustes no `ThemeContext` e melhoria na legibilidade do código da página principal.

### v2.0.1 — Correções de metadados e documentação

Ajustes pontuais nos metadados do `package.json`, com substituição de URLs genéricas pelos links oficiais do repositório, e atualização da seção de autor no README.

### v2.0.0 — Repaginação visual, melhorias de UX e integração contínua

Versão com grande evolução visual e estrutural: repaginação completa da interface, implementação de bandeiras nas moedas, melhoria no dropdown de seleção, refinamentos gerais de UX, adição do workflow de GitHub Actions e remoção de arquivos duplicados do repositório.

### v1.0.0 — Primeira versão estável

Lançamento inicial com as funcionalidades principais: conversão com cotações atualizadas, interface responsiva, histórico de conversões, sistema de favoritos, tratamento de erros e persistência via `localStorage`.

---

## 📈 Melhorias Futuras

- Adicionar testes específicos para mais componentes reutilizáveis;
- Ampliar a suíte E2E para favoritos, histórico e cenários de erro;
- Adicionar screenshots atualizados do tema claro e do tema escuro;
- Adicionar gráfico de variação cambial por período;
- Adicionar alertas de preço para pares de moedas monitorados;
- Adicionar detecção automática de localização para seleção padrão de moeda;
- Adicionar PWA para experiência instalável;
- Persistir dados em backend próprio;
- Criar autenticação para histórico entre dispositivos;
- Suportar mais moedas e criptomoedas.

---

## 📄 Licença

Este projeto está sob a licença MIT. Veja o arquivo `LICENSE` para mais detalhes.

---

## 👨🏻‍💻 Autor

**Marcos Felipe França**

[LinkedIn](https://www.linkedin.com/in/marcosfelipefrc) · [GitHub](https://github.com/felipe-frc)
