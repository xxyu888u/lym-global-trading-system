# LYM Founder-Only Funds Governance

## Policy

The sole Root Owner / Founder is the final platform authority for every operation that can move, release, reserve, freeze, unfreeze, reconcile, or otherwise change control of real funds or customer assets. This policy does not override applicable law, court orders, regulator directions, or mandatory safeguarding obligations.

## Role boundaries

- **Founder (sole Root Owner):** owns the platform funds-control policy and is the only in-platform approver for real-money financial actions, subject to applicable law and independent controls.
- **AI operator:** may monitor, reconcile read-only data, detect anomalies, prepare evidence, and submit approval requests. It must not execute or approve its own request, alter balances, release funds, or change live-money controls.
- **Other administrators and members:** have no authority to move, release, freeze, unfreeze, or reclassify funds unless a separately reviewed policy explicitly grants a narrow legally required operational role. No such role is currently authorized.

## Actions requiring Founder approval

1. Deposits being credited to customer balances, withdrawals, payouts, refunds, and transfers.
2. Any manual balance adjustment, journal correction, write-off, or asset reclassification.
3. Creation or modification of treasury, custody, settlement, reserve, or safeguarding accounts.
4. Funds or asset holds, freezes, releases, and unfreezes, except where a mandatory legal process requires immediate action.
5. Enabling or disabling live trading, settlement, custody, payment, or other real-money functionality.
6. Any movement of platform treasury funds or customer assets.

Approval must be bound to a specific immutable request containing the action, amount, asset, source and destination accounts, beneficiary, reason, evidence references, risk checks, expiry, and unique idempotency key. A generic or blanket approval is not valid.

## Enforcement requirements

- Deny by default: no financial action executes without an authenticated Founder approval for that exact request.
- Separate proposer and approver identities; reject self-approval by any agent or service identity.
- Enforce authorization server-side and, where possible, with database constraints or narrowly scoped database roles. Hiding UI controls is not authorization.
- Use double-entry postings in balanced journals; never edit posted entries in place. Corrections use linked reversal and replacement entries.
- Make approval consumption and financial execution atomic and idempotent to prevent replay or duplicate payout.
- Record append-only audit events for request creation, evidence, approval/rejection, execution, failure, and reconciliation.
- Require independent reconciliation and operational controls. Founder approval alone does not establish legal authority, asset safeguarding, solvency, or correctness.
- On evidence gaps, conflicting records, incomplete audit logging, or tool/dependency failure, stop the affected financial workflow. Do not retry indefinitely.
- Do not expose credentials, private keys, seed phrases, or signing secrets in the Founder UI or logs.

## Current release boundary

This document records the required governance policy; it is not proof that all controls have been implemented. The current LYM trading schema remains paper-only, with live execution disabled and the kill switch engaged. Do not accept, custody, credit, transfer, withdraw, settle, or trade real customer funds until the enforcement controls above are implemented, independently tested, and the relevant legal and safeguarding approvals are verified.

## Required acceptance tests

- AI operator and ordinary administrator cannot execute or approve any real-money action.
- An AI operator cannot approve its own request, including through a service account or alternate API route.
- Founder approval for one request cannot be replayed against another request or a changed amount/beneficiary.
- Duplicate requests and retries cannot cause duplicate postings or payouts.
- Every financial journal transaction balances per asset and has a complete audit trail.
- Missing evidence, contradictory account state, audit-write failure, or dependency outage blocks execution.
- Unauthorized direct API calls fail even when the caller bypasses the user interface.
