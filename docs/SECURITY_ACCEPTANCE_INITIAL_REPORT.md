# LYM Security Acceptance — Initial Findings

Date: 2026-12-13
Scope: feature/secure-trading-core at 035562645d18e3b7dfd49a1554f5e6c394554628; production Neon branch br-odd-grass-biamdefv; GitHub Actions CI run 49090590952.

## Result

**NOT APPROVED for real-money production.** This is an initial technical acceptance review, not a certification, penetration test, legal opinion, or authorization to handle customer funds. Keep live execution disabled and the kill switch engaged.

## Checks that passed

- GitHub Actions CI build job completed successfully for commit 035562645d18e3b7dfd49a1554f5e6c394554628. The workflow runs npm install and npm run build.
- Production database has the eight expected trade_* tables.
- Database constraints enforce paper-only order and fill execution, disabled live instruments and accounts, live_execution_enabled=false, and kill_switch_engaged=true.
- The trade risk decision constraint prevents an allow decision unless data consistency, evidence completeness, log completeness, and tool health are all true.
- Existing asset-ledger database triggers include append-only protection for ledger entries and asset transactions, a deferred per-asset balancing check, and a frozen-asset posting guard.
- Existing asset-controls API checks the unique Founder identity for asset freeze/unfreeze actions.

## Blocking findings

### Critical — no production trading implementation

The reviewed PR adds database schema and documentation only. The repository tree contains no trade order/matching/settlement API routes or matching engine implementation. The schema is not a functioning trading venue.

### Critical — real-money paths are structurally unavailable

Production CHECK constraints intentionally reject live order/fill execution and require the kill switch to remain engaged. This is correct fail-closed behavior; do not remove these constraints as part of this review.

### High — no trade-table database triggers or row-level security policies

Read-only catalog inspection found no triggers and no RLS policies on trade_* tables. State-transition enforcement, immutable order/fill event controls, and database-level role isolation have not been demonstrated.

### High — risk-case read access is broader than the requested role model

The risk-cases API GET permits hasAdminAccess() OR hasAIManagerAccess(). This allows ordinary administrators to read risk cases, contrary to the requested Founder + unique AI operator access boundary. The route needs correction and tests before acceptance.

### High — founder-only funds governance is documented, not enforced end-to-end

The new funds-governance document describes the intended policy, but there is no demonstrated complete deposit, withdrawal, payout, transfer, custody, settlement, or approval-consumption implementation. Founder-only authorization must be enforced server-side and atomically for every financial action.

### High — asset ledger does not prove customer-funds readiness

The existing ledger schema has useful balancing and append-only controls, but the review has not established complete deposit evidence verification, withdrawal authorization, settlement workflows, independent reconciliation, safeguarding, or a production custody model.

### Medium — CI is not a security acceptance suite

The CI workflow only installs dependencies, prints npm audit findings while suppressing audit failure, and builds the app. It does not run unit/integration/security tests, dependency-policy gates, authorization tests, migration tests, fault injection, or ledger invariants.

### Medium — production deployment is currently blocked

The GitHub status for the reviewed commit reports Vercel deployment rate-limited, with retry after 24 hours. The reviewed branch is in an open draft PR and is not the production deployment.

## Required evidence before reconsideration

1. Implement paper-only order APIs and deterministic internal matching, with state-machine and idempotency tests.
2. Add database-enforced append-only order/fill/audit events and valid state-transition rules.
3. Fix risk-case GET authorization and test Founder, AI operator, ordinary admin, and member access.
4. Implement exact-request Founder approval for all financial mutations; prohibit agent/service self-approval and replay.
5. Implement and test deposit, withdrawal, transfer, fee, reversal, and settlement ledger flows with atomic double-entry posting and reconciliation.
6. Add authorization, concurrency, replay, duplicate-request, insufficient-balance, frozen-account, audit-write-failure, data-conflict, and dependency-outage tests.
7. Complete independent security, operational resilience, accounting, and jurisdiction-specific legal/safeguarding reviews.
8. Deploy a reviewed release and verify the running production build and controls. Do not enable live execution until all gates pass.

## Release decision

**FAIL / BLOCKED for real-money activation.** The existing fail-closed controls must remain unchanged. No production funds should be accepted, credited, transferred, withdrawn, custodied, or traded under this review.
