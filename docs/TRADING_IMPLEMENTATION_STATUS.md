# LYM Trading Build — Implementation and Release Status

## Implemented in this branch

- Deterministic in-memory paper order book with price-time priority, maker-price execution, partial fills, FOK/IOC handling, self-trade prevention, idempotency, integer fixed-point arithmetic, and a 1% venue-fee calculation.
- Authenticated paper-only order API and a transactional PostgreSQL paper execution service using an instrument-scoped advisory lock.
- Database migration defining internal match records, non-self-trade constraints, opposite-side and limit-price checks, remaining-quantity checks, risk-decision checks, append-only match/fill/risk/order-event protections, and order-state transition guards.
- Risk-case GET permission narrowed to the sole Founder and unique AI operator; ordinary administrators are excluded.
- Node test suite and CI steps for tests, TypeScript checks, and production build.

## Explicit limitations

- The matching code is **paper-only**. It does not debit or credit customer balances, custody assets, process deposits or withdrawals, transfer funds, or settle real trades.
- The 1% venue fee is calculated and recorded on simulated matches. fee_payer_policy='unassigned' deliberately prevents the code from assuming whether buyer, seller, or both bear the fee. A Founder-approved fee payer policy and ledger posting flow are still required.
- The PostgreSQL migration is committed but has not been applied to production. The API requires the new trade_matches table and triggers, so it must not be deployed independently of the reviewed migration.
- No production live order route, real-money execution adapter, custody, payment, withdrawal, or settlement service is implemented.
- Database row-level security is not enabled by this migration. It needs a separately reviewed application database-role design; application authorization alone is not a substitute for RLS where RLS is required.
- The founder-only funds policy is not yet enforced across all real-money mutation paths because those production paths do not yet exist.
- The repository CI run that passed during this build was for an earlier commit in the same PR; the latest additions require a fresh CI run and review.

## Mandatory release gate

Do not apply this migration to production, deploy the paper API, accept customer funds, or enable live execution until:
1. The migration has been tested on a disposable database with the complete production schema and SQL assertions.
2. Current-branch CI passes on the exact commit to be merged.
3. Integration tests cover concurrent orders, duplicate keys, self-trade, partial fills, FOK/IOC, rollback, risk failures, and audit-trigger failures.
4. Founder approval is bound to immutable action details and atomically consumed by every real-money operation.
5. Double-entry settlement, reconciliation, safeguarding, independent security review, and jurisdiction-specific legal approval are complete.
6. The 1% fee payer and allocation policy is explicitly approved and reflected in user disclosures.

## Current decision

**Not approved for real-money production.** Keep live_execution_enabled=false and kill_switch_engaged=true. This branch is a paper-trading implementation and security-hardening work in progress, not a live exchange release.
