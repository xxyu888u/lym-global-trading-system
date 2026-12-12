# LYM Global Platform

A global-facing advertising and community platform MVP.

## Implemented
- Responsive public landing page and advertising inquiry flow
- Server-side Zod validation and PostgreSQL persistence
- Audit events for inquiry submissions and reviews
- Admin-only inquiry review API and aggregate overview API, protected by a server-side bearer token
- Baseline HTTP security response headers
- Database foundations for member profiles, roles, and reporting-only revenue entries
- GitHub Actions build workflow

## Database
Apply `db/schema.sql` to PostgreSQL. It is additive and creates the inquiry, audit, member profile, and reporting ledger tables. `member_profiles.auth_subject` is intended to be supplied by a trusted identity provider; this project does not store passwords or issue sessions.

## Admin API
Set `ADMIN_API_TOKEN` as a server-side secret with at least 32 characters. Never expose it in browser code, public build variables, logs, or source control.

- `GET /api/admin/ads?status=pending|approved|rejected` lists at most 100 inquiries.
- `PATCH /api/admin/ads` accepts `{ "id": "<uuid>", "status": "approved" | "rejected" }` and records an audit event.
- `GET /api/admin/overview` returns member/inquiry counts and reporting-ledger aggregates.

All endpoints require `Authorization: Bearer <ADMIN_API_TOKEN>`. No admin browser UI is enabled until a real authenticated session and role-based authorization layer are implemented.

## Revenue and financial safety
`revenue_entries` is a reporting ledger only. It does not collect money, process payments, hold funds, calculate user balances, or enable withdrawals. Never treat an entry as proof of settlement without reconciliation against a trusted payment provider and accounting records.

## Local setup
1. Copy `.env.example` to `.env.local`; configure `DATABASE_URL` and a strong `ADMIN_API_TOKEN`.
2. Apply `db/schema.sql` to PostgreSQL.
3. Run `npm install`, then `npm run dev`.

## Not enabled
Self-service registration, password authentication, member sessions, paid advertising checkout, deposits, withdrawals, custody, and trading are not enabled. Before enabling these, complete identity/security design, authorization review, privacy and legal review for each operating jurisdiction, monitoring, backups, incident response, and independent security testing.
