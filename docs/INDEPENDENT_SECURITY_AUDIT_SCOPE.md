# LYM Independent Security Audit — Engagement Scope and Release Criteria

Date: 2026-12-13
Repository: https://github.com/xxyu888u/lym-global-trading-system
Working branch: feature/secure-trading-core
Status: NOT AUDITED — independent external assessor required

## Independence statement

The implementation team and the AI assistant that helped author these changes are not an independent security assessor. Passing CI, code review by the implementer, and successful database smoke tests are not a penetration test, SOC report, financial audit, or release certification. No claim of independent security approval is made.

## Required assessor

Engage an independent security firm with demonstrable experience in exchange/matching systems, custodial financial ledgers, PostgreSQL authorization, and incident response. The assessor must not have authored the code or configured the production controls under review. The assessor must identify its firm, named reviewers, methodology, test dates, scope, limitations, and signed final report.

## Mandatory scope

1. Identity and authorization
   - Verify Founder, AI Operator, member, and service identities are mutually exclusive.
   - Test horizontal and vertical privilege escalation across every financial and risk endpoint.
   - Verify MFA/step-up authentication for Founder approval and sensitive account recovery.
   - Verify sessions, CSRF, rate limits, API key handling, and account suspension.
2. Order lifecycle and matching
   - Test price-time priority, partial fills, cancellation races, FOK/IOC/GTC, duplicate client IDs, replay, self-trade, market manipulation, and concurrent matching.
   - Verify no order can bypass risk approval or asset reservation.
   - Verify a fill cannot be reported as settled until its balanced ledger transaction commits.
3. Custody and financial ledger
   - Independently reconcile every customer liability to safeguarded/custodied assets.
   - Test double-entry invariants per asset, overdrafts, negative balances, frozen accounts, duplicate approvals, duplicate execution, partial failure, and reversals.
   - Verify deposits are credited only after independently verified incoming funds.
   - Verify withdrawals are not marked paid until independently verified external payout evidence exists.
   - Verify trade holds, releases, fees, refunds, and settlement are atomic and replay-safe.
4. Database and infrastructure
   - Review PostgreSQL roles, grants, RLS/FORCE RLS, SECURITY DEFINER functions, triggers, backup/restore, PITR, encryption, key management, and production secrets.
   - Test race conditions, deadlocks, connection loss, database failover, missing audit writes, queue failures, and dependency outages.
   - Verify immutable logs are exported to an independently controlled append-only destination.
5. Application and supply chain
   - SAST, dependency and container scanning, secret scanning, DAST, fuzzing, and targeted penetration testing.
   - Review build provenance, branch protection, signed releases, deployment rollback, and production artifact identity.
6. Operational resilience
   - Test kill switch under partial outages, stuck orders, settlement failure, ledger imbalance, data divergence, and suspected compromise.
   - Review incident response, customer communications, disaster recovery, business continuity, and recovery-point objectives.

## Required deliverables

- Signed report tied to exact Git commit SHA, database migration hashes, and deployed artifact digest.
- Findings ranked Critical/High/Medium/Low with proof, impact, remediation, and retest status.
- Independent ledger/custody reconciliation opinion.
- Written confirmation that all Critical and High findings are fixed and retested.
- Explicit residual-risk statement and assessor release recommendation.

## Release criteria

Real-money trading must remain disabled until:
- No unresolved Critical or High findings remain.
- The independent assessor signs an approval for the exact release candidate.
- The legal/licensing matrix is signed off by qualified counsel for each customer jurisdiction and product.
- Customer assets and liabilities reconcile exactly; custody evidence is current.
- RLS/application-role isolation and least-privilege access are verified.
- Production deployment is independently verified and rollback/kill-switch tests pass.

## Current engineering evidence

- A paper-only internal matcher exists on the feature branch.
- Database guardrail and PostgreSQL CI tests are being expanded.
- Founder-approved ledger posting APIs and live-match settlement code are feature-branch work only.
- Production has not received these new changes.
- This document is an audit engagement specification, not an audit certificate.
