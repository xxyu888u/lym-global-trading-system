# LYM Financial API Contract (Feature Branch)

Status: implementation work on feature/secure-trading-core; not production deployed.

## Approval lifecycle

1. A member or the AI Operator submits POST /api/admin/financial-operations with:
   - requestKey, operationType, assetCode, amount, subjectUserId;
   - beneficiarySnapshot.beneficiaryReference;
   - operationPayload.purpose and operation-specific fields;
   - evidenceReference.
2. The Founder reviews GET /api/admin/financial-operations and approves or rejects with PATCH /api/admin/financial-operations.
3. Approval is bound to an immutable SHA-256 digest and expires after 24 hours.
4. Only the unique Founder can execute an approved request.

## Founder-only ledger execution

POST /api/admin/financial-operations/execute

Body:
{
  "requestId": "UUID",
  "expectedPayloadSha256": "64 lowercase hex characters",
  "executionReference": "unique external or reconciliation reference"
}

Supported internal postings:
- deposit_credit: customer wallet credit against deposit-clearing account; use only after independently verifying actual incoming funds.
- withdrawal: customer wallet debit into withdrawal-payable reserve.
- internal_transfer: debit subject user and credit operationPayload.targetUserId.
- fee_adjustment: debit customer and credit fee revenue.
- refund: credit customer against refund-clearing account.
- custody_release: debit withdrawal-payable reserve against custody-settlement account; must reference the original consumed withdrawal execution and include Founder-approved payout evidence.

The approval consumption, asset transaction, entries, execution reference, and audit event share one database transaction. Any error rolls the whole transaction back.

## Live trade settlement

POST /api/admin/financial-operations/settle-trade

Body uses the same approval fields as above. The approved request must be operationType=settlement and bind tradeMatchId, feePayer (buyer or seller), subjectUserId, and quote notional. The route rejects paper matches and requires the live system gate to be open. It posts buyer/seller base and quote asset entries plus the 1% fee to the fee-revenue account, then records one immutable settlement execution.

The current database schema still enforces paper-only order/match execution and the production live gate is closed. Therefore this endpoint is a guarded release-path implementation, not a currently usable real-money trading service.

## Customer read APIs

- GET /api/assets/balances — only the authenticated user's own balances and freeze status.
- GET /api/assets/ledger — only the authenticated user's own ledger entries.

## Asset controls

POST /api/admin/assets/freeze — Founder-only, version-checked freeze/unfreeze with a reason and audit event. Database ledger triggers reject postings to frozen user accounts.

## Important boundaries

- Ledger postings are internal book entries, not bank transfers, blockchain broadcasts, or custody-provider instructions.
- A deposit must not be credited until actual incoming funds are independently verified.
- A withdrawal is not externally paid merely because the wallet balance is reserved or a ledger transaction is posted. The external payout must be executed through an authorized custody/banking process and supported by evidence before the Founder records custody release.
- No production migration or deployment has been performed for these new APIs.
- Do not use the API for customer money until legal authorization, independent security audit, RLS/least-privilege review, custody reconciliation, and production end-to-end release testing are complete.
