# LYM Security Acceptance — Updated Engineering Review

Date: 2026-12-13
Reviewed branch: feature/secure-trading-core
Reviewed head at report update: 0100152944d50b5be0e2039e8012850762ead6c5
Production Neon branch: br-odd-grass-biamdefv
Isolated acceptance branch: br-young-math-bil8lybn
Pull request: https://github.com/xxyu888u/lym-global-trading-system/pull/5

## Result

**FAIL / BLOCKED for real-money activation.** The feature branch now contains materially more engineering than the initial review, including paper matching, Founder approval, double-entry ledger posting, customer ledger read APIs, asset freeze controls, and a guarded future-live settlement endpoint. None of this is an independent security certification, legal opinion, or production release approval.

Production live execution must remain disabled and the kill switch engaged.

## Implemented and tested on the feature branch

- Deterministic internal paper matcher with price-time priority, partial fills, GTC/IOC/FOK, self-trade prevention and idempotency.
- Database-enforced paper-only order/match behavior, risk approval gates, immutable trade matches/fills/risk decisions/order events, and order lifecycle controls.
- Founder-controlled financial request/approval workflow with exact payload SHA-256, expiry, self-approval prevention and one-time consumption.
- Founder-only internal ledger execution API for deposit credits, withdrawal reserves, internal transfers, fee adjustments, refunds and evidence-bound custody-release ledger postings.
- Atomic transaction design: approval consumption, asset transaction, balanced ledger entries, execution record and audit event share one PostgreSQL transaction.
- Customer-only balance and ledger-history APIs.
- Founder-only versioned asset freeze/unfreeze API.
- Deferred per-asset ledger balancing, append-only ledger and account controls, frozen-account posting guard, customer overdraft prevention, negative withdrawal-reserve prevention, and deterministic account locking.
- Future-live trade settlement endpoint requires a live match, open system gate, exact match notional, Founder approval and buyer/seller fee-payer binding. It rejects paper matches.
- Independent audit scope and preliminary legal/licensing review documents.

## Validation evidence

- Updated ledger migration was applied and inspected on isolated Neon branch br-young-math-bil8lybn, not production.
- GitHub Actions run 49096476549 passed migration setup, npm audit (0 vulnerabilities), 25 tests (0 failures, 0 skipped), TypeScript checks and production build for commit 9dafb65a6e6f060a2a7fe6a1122e2a971b90b96d.
- A later run for commit 0100152944d50b5be0e2039e8012850762ead6c5 has passed migration setup, dependency audit, automated tests and TypeScript checks; production build was still in progress at report time.
- PostgreSQL integration tests cover ledger balancing, append-only behavior, insufficient customer balance, negative withdrawal reserve, frozen account protection, matching concurrency, self-trade prevention and Founder approval consumption with a ledger posting.
- Production database inspection found 4 customer asset accounts, 0 system asset accounts and 0 ledger entries. The new financial approval/execution/settlement tables are absent from production. Production has no trade_matches table.
- Production controls remain live_execution_enabled=false and kill_switch_engaged=true.

## Outstanding release blockers

### Critical — no live order reservation and execution path

The matching engine remains paper-only. No production-capable live order reservation/hold workflow has been released. The settlement endpoint is guarded future-live scaffolding; the current database constraints reject live orders and live matches. A paper fill cannot be settled as real money.

### Critical — no external payment or custody rail

The ledger APIs post internal book entries only. No bank transfer, card payment, blockchain broadcast, wallet-signing, or custody integration is connected. Incoming funds must be independently verified before crediting; an external payout must be completed and evidenced before recording custody release. A ledger posting does not move external money.

### Critical — no independent security audit

The implementation team and AI assistant that authored changes cannot certify their own work. An independent firm must perform the scope in docs/INDEPENDENT_SECURITY_AUDIT_SCOPE.md and sign a report tied to the exact code, schema and deployment artifacts.

### Critical — legal/licensing status not verified

No operating legal entity name or public licence identifiers have been provided for registry matching. No BitLicense, New York trust charter, money-transmitter authority, FinCEN MSB status, product classification or jurisdictional legal opinion has been independently verified. See docs/LEGAL_REGULATORY_RELEASE_REVIEW.md.

### High — RLS and least-privilege database roles incomplete

The application still uses the existing database connection model. RLS/application-role isolation and a reviewed session-context design have not been implemented or independently verified.

### High — customer asset safeguarding and reconciliation not established

The feature branch has internal ledger controls, but there is no evidence that customer liabilities are backed by independently verified safeguarded assets, no independent daily reconciliation, and no insolvency/customer-asset segregation opinion.

### High — fee allocation policy not finalized

The 1% fee is calculated by the paper matcher. Future settlement approvals require an explicit buyer or seller fee payer. A platform-wide policy has not been selected and no live fee has been collected.

### High — production release not performed

PR #5 remains open and draft. The new migrations and APIs have not been applied to production or deployed. Production has no system ledger accounts, no ledger entries and no trade_matches table.

## Required before any real-money release

1. Complete and independently test live order reservation, cancellation/release, match lifecycle and settlement atomicity.
2. Implement and test external deposit/payout evidence workflows or a properly authorized direct bank/custody interface.
3. Establish RLS and least-privilege database roles; complete MFA/step-up Founder approval.
4. Obtain independent security, accounting, custody/safeguarding and operational-resilience reports.
5. Verify the operating entity's exact permissions for each asset and jurisdiction with qualified counsel and regulator records.
6. Block any customer jurisdiction or product for which authorization is not established; specifically assess the mainland China virtual-currency prohibition described in the legal review.
7. Complete production migration, deployment, reconciliation, rollback and kill-switch tests on a reviewed release candidate.

## Release decision

**NOT APPROVED for real-money activation.** Do not merge/deploy the release, accept customer funds, credit deposits, process withdrawals, or enable live execution until all blockers are closed and independently verified.
