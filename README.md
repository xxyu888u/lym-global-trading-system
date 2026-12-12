# LYM Global Platform

A global-facing advertising and community platform MVP. The first release focuses on public discovery and an auditable advertising inquiry workflow. Trading, custody, deposits, withdrawals, and payment collection are intentionally disabled.

## Stack
- Next.js App Router + TypeScript
- PostgreSQL
- Docker-ready deployment

## Local setup
1. Copy `.env.example` to `.env.local` and set `DATABASE_URL`.
2. Run `db/schema.sql` against PostgreSQL.
3. Run `npm install`, then `npm run dev`.

## Release status
This is an MVP scaffold, not a production financial service. Before enabling accounts, paid ads, or financial functions, complete authentication, authorization, abuse controls, privacy/legal review, monitoring, backups, and independent security testing. Never commit secrets or accept user funds through this preview.
