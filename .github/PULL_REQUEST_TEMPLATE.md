## Summary

<!-- Concise summary of what changed and why. -->

## Scope

- [ ] Feature (`feat`)
- [ ] Bug fix (`fix`)
- [ ] Refactor (`refactor`)
- [ ] Tests (`test`)
- [ ] CI / Security (`ci`)
- [ ] Tooling / Governance (`chore`)
- [ ] Documentation (`docs`)

## Verification & Test Evidence

<!-- Record actual commands executed and measured outcomes. Do not claim unexecuted checks passed. -->

- [ ] `npm run lint`
- [ ] `npm run type-check`
- [ ] `npm run test:coverage`
- [ ] `npm run build`
- [ ] `npm run test:e2e`

## Architectural Impact

<!-- Describe any impact on module boundaries, domain contracts, state management, or dependencies. Write "None" if not applicable. -->

## Security & Hygiene Checklist

- [ ] No secrets, tokens, or credentials added to code, docs, or configs.
- [ ] No sensitive values exposed via `VITE_*` variables.
- [ ] No backups, temporary scripts, or residual files left in the repository root.
- [ ] Coverage thresholds and lint rules were preserved without weakening.
- [ ] `package-lock.json` changes (if any) were generated strictly via `npm` for intentional updates.
