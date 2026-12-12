# Security Policy

## Reporting a vulnerability

Do not disclose suspected vulnerabilities in public issues or pull requests. Until a monitored private security contact is published, do not include exploit details, personal data, credentials, or production secrets in public communications.

## Current security boundaries

- The sign-in page is informational only; it does not collect credentials.
- Admin APIs require a server-side bearer token configured as `ADMIN_API_TOKEN`. Keep this token out of browser code, client-exposed environment variables, source control, screenshots, and logs.
- The admin token is a temporary service credential, not a replacement for individual administrator accounts, MFA, session management, or role-based access control.
- Advertising inquiries are untrusted user input and must be reviewed before publication.
- Revenue records are reporting-only and are not proof of payment settlement or user balances.
- No deposits, withdrawals, custody, or trading are enabled.

## Before production launch

1. Replace the shared admin token with an established identity provider, individual administrator identities, MFA, short-lived server-managed sessions, and role-based authorization.
2. Add rate limiting and abuse monitoring at the edge or through a shared store appropriate to the deployment environment.
3. Configure secrets in the hosting provider's secret manager and rotate any exposed credentials immediately.
4. Verify database backups, restore procedures, least-privilege database credentials, TLS, and operational alerts.
5. Complete independent security testing and privacy/legal review for every intended operating jurisdiction.

## Supported versions

Only the latest deployed revision is intended to receive security fixes while the project remains an MVP.
