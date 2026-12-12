# LYM Global Platform

A global-facing advertising and community platform MVP. The first release focuses on public discovery and an auditable advertising inquiry workflow.

## Current functionality
- Responsive public landing page
- Advertising placement inquiry form
- Server-side input validation using Zod
- PostgreSQL persistence for advertising inquiries
- Audit event records for inquiry submissions
- Sign-in placeholder only; no credentials are collected
- Basic browser security response headers

## Stack
- Next.js App Router + TypeScript
- PostgreSQL (pg)
- Docker-ready deployment

## Local setup
1. Copy .env.example to .env.local and set DATABASE_URL.
2. Run db/schema.sql against PostgreSQL.
3. Run npm install, then npm run dev.

## Deployment
Deploy the Next.js application to a Node.js-compatible hosting provider. Configure DATABASE_URL as a server-side secret and run the SQL schema against the production PostgreSQL database before enabling the advertising inquiry endpoint. Do not expose database credentials in client-side variables.

## Release status and safety boundary
This is an MVP scaffold, not a production financial service. Account authentication, paid advertising checkout, user balances, deposits, withdrawals, custody, and trading are not enabled. Do not accept user funds or promise income or returns. Before enabling accounts, paid ads, or financial functions, complete authentication, authorization, abuse controls, privacy/legal review for each operating jurisdiction, monitoring, backups, incident response, and independent security testing.
