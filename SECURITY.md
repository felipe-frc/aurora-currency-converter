# Security Policy

## Supported Versions

Security updates are maintained on the default branch (`main`) and the latest release tag.

| Version | Supported |
| ------- | --------- |
| `main` / latest (`2.4.x`) | Yes |
| `< 2.4.0` | No |

## Reporting a Vulnerability

**Do not open public GitHub issues for suspected security vulnerabilities or exposed secrets.**

To report a vulnerability responsibly:

1. Check whether **GitHub Private Vulnerability Reporting** is enabled under the repository's **Security -> Advisories** tab and submit a private report there if available.
2. If private vulnerability reporting is not enabled on the repository, contact the repository maintainer (`@felipe-frc`) directly through GitHub without disclosing exploit details or sensitive material in public threads.

Please include:

- A clear description of the vulnerability and its potential impact.
- Affected files, components, or workflow definitions.
- Minimal reproduction steps (never include real credentials or third-party secrets).
- Any suggested mitigation, if known.

## Security Hygiene Rules

- Never commit `.env` files with real credentials, API keys, private keys, or certificates.
- Never store secret values in `VITE_*` variables, as Vite embeds them into client-side bundles.
- Automated controls in this repository include Gitleaks secret scanning, CodeQL static analysis, `npm audit`, and Dependabot updates.
