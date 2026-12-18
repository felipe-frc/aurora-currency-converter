# Contributing to Meridian (`aurora-currency-converter`)

Thank you for contributing to **Meridian — Global Financial Intelligence** (repository slug `aurora-currency-converter` and internal `Aurora.*` namespaces are preserved for historical and CI compatibility). To maintain engineering quality, security, and traceability, all contributions must follow the standards below.

## Branching Model (GitHub Flow)

- `main` is the protected integration branch and must always remain releasable.
- Never commit implementation changes directly to `main`.
- Create a short-lived, scoped branch from an up-to-date `main` (e.g., `feat/<scope>`, `fix/<scope>`, `chore/<scope>`, `ci/<scope>`, `test/<scope>`, `docs/<scope>`).
- Open a Pull Request targeting `main` for review and automated quality gates.

## Commit Conventions

Use **Conventional Commits** in **English** with atomic, well-scoped commits:

- `feat(scope): add ...`
- `fix(scope): resolve ...`
- `refactor(scope): simplify ...`
- `test(scope): cover ...`
- `ci(scope): harden ...`
- `chore(scope): update ...`
- `docs(scope): align ...`

## Mandatory Local Validations

### Front-end (`Node.js 24 LTS` defined in `.nvmrc`)

Run inside `frontend/`:

```bash
cd frontend
npm ci
npm run lint
npm run type-check
npm run test:coverage
npm run build
npm run test:e2e
```

### Back-end (`.NET 10 LTS`)

Run from the repository root:

```bash
dotnet build backend/AuroraFx.sln -c Release
dotnet test backend/tests/Aurora.UnitTests/Aurora.UnitTests.csproj -c Release
dotnet test backend/tests/Aurora.ArchitectureTests/Aurora.ArchitectureTests.csproj -c Release
```

Do not disable tests, weaken lint rules, or lower coverage thresholds to pass checks.

## Repository Hygiene & Security Rules

- **No secrets**: never commit tokens, passwords, API keys, connection strings, or private keys. Never place sensitive values in `VITE_*` environment variables.
- **No backups or residual files**: never leave ZIPs, snapshots, temporary scripts, or ad-hoc report files in the repository root.
- **No destructive Git operations**: do not use `git push --force`, `git reset --hard`, `git clean -fd`, or history rewrites on shared branches without explicit maintainer authorization.
- **Lockfile integrity**: update `package-lock.json` only through `npm` commands corresponding to intentional dependency changes.

## Pull Request Approval Criteria

A Pull Request is eligible for merge only when:

1. All required CI checks (lint, type-check, test coverage, build, E2E, secret scanning, dependency audit, CodeQL) pass.
2. Code changes are reviewed and approved according to `.github/CODEOWNERS`.
3. The PR template checklist is completed with factual test evidence and confirmation of zero residual files.
