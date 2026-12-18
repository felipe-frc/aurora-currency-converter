# Security Policy — Meridian (Global Financial Intelligence)

## Supported Versions

Security updates are maintained on the default branch (`main`) and the active release line.

| Version | Supported |
| ------- | --------- |
| `main` / `3.0.x` (Meridian) | Yes |
| `< 3.0.0` | No |

## Reporting a Vulnerability

**Do not open public GitHub issues for suspected security vulnerabilities or exposed secrets.**

To report a vulnerability responsibly:

1. Use **GitHub Private Vulnerability Reporting** under the repository's **Security -> Advisories** tab if enabled.
2. Otherwise, contact the repository maintainer (`@felipe-frc`) directly through GitHub without disclosing exploit details or sensitive material in public threads.

Please include:

- A clear description of the vulnerability and its potential impact.
- Affected files, components, endpoints, or workflow definitions.
- Minimal reproduction steps (never include real credentials or third-party secrets).
- Any suggested mitigation, if known.

## Security & Privacy Hygiene Rules

- Never commit `.env` files with real credentials, API keys, private keys, or certificates.
- Never store secret values in `VITE_*` variables, as Vite embeds them into public client-side bundles.
- Private API keys (BEA, BLS, EIA, database passwords) remain strictly server-side or protected via local Windows DPAPI (`scripts/Save-AuroraSecret.ps1`).
- Optional analytics (`VITE_GA4_MEASUREMENT_ID`) is disabled by default and gated behind explicit user consent (Google Consent Mode v2).
- Automated controls in this repository include Gitleaks secret scanning, CodeQL static analysis (JS/TS and C#), `npm audit`, NuGet vulnerability checks, and Dependabot updates.
