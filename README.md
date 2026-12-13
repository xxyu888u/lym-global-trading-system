# LYM Global Trading System

LYM is a Next.js platform MVP with Better Auth, PostgreSQL, founder/admin controls, membership entitlements, and advertising inquiry workflows.

## Implemented in the application

- Username/password registration and sign-in through Better Auth; passwords are hashed by the auth provider and are never written to application audit logs.
- Server-side founder and administrator authorization. Founder identity is controlled by the server-only `SUPER_ADMIN_USER_IDS` allowlist; ordinary admin grants cannot create or change founder access.
- Admin dashboard for member search, membership grants, account suspension/reactivation, administrator appointment/revocation, ad review, overview reporting, and audit history.
- Membership entitlements are stored as time-bounded server-side records. Founder grants create daily, monthly, yearly, or lifetime entitlements; setting a member to free revokes active entitlements.
- Suspension revokes existing sessions and blocks subsequent sign-in.
- Founder-only soft deletion for already suspended non-admin accounts, retaining audit and business references.
- Advertising inquiry submission, review, and sales-pipeline workflows, with hourly per-edge-IP throttling and bounded request bodies.
- Evidence-based risk reporting with founder-only approval before account suspension; the reporter cannot approve their own case.
- Reporting-only revenue aggregates.
- Limited Binance Spot public market data for BTC, ETH, BNB, SOL, and XRP; this is market information only, not order execution. These are not payment confirmations, user balances, or withdrawable funds.

## Required database migration

Before using founder soft deletion in production, apply:

```sql
-- db/migrations/20261212_allow_soft_deleted_members.sql
ALTER TABLE member_profiles DROP CONSTRAINT IF EXISTS member_profiles_status_check;
ALTER TABLE member_profiles
  ADD CONSTRAINT member_profiles_status_check
  CHECK (status IN ('pending', 'active', 'suspended', 'deleted'));
```

The migration was applied to the production Neon database on 2026-12-12. Soft deletion remains founder-only, requires the account to be suspended first, and preserves audit and business references.

The current Neon database also contains `membership_entitlements`; the membership API now writes and revokes those entitlement rows so the dashboard's entitlement resolver can enforce expiry.

## Not implemented / not enabled

The following are not complete and must not be represented as live features:

- Real-money spot/DEX trading, order routing, execution, settlement, or automated trading.
- Custody, user balances, deposits, withdrawals, transfers, or freezing funds.
- Payment-provider checkout, verified payment webhooks, automatic paid membership activation, refunds, or chargebacks.
- P2P order matching, dispute handling, or end-to-end encrypted chat.
- Production market-data feeds, price alerts, and portfolio valuation.
- Custody, asset freezing, or recovery of user funds (the platform does not hold user assets).
- Phone/SMS login and email OTP until verified delivery providers and credentials are configured.

No real funds should be accepted, held, transferred, or traded through this application. Live financial services require a confirmed operating jurisdiction and legal entity, applicable licenses/registrations, a vetted execution/custody/payment architecture, independent security review, operational monitoring, incident response, and reconciliation controls. These are release gates, not optional later enhancements.

## Non-negotiable transaction safety rules

- No agent or service may approve its own action.
- No trading when evidence is insufficient or data sources conflict.
- No trading without complete, tamper-evident logs.
- Any tool/provider failure halts trading; do not retry indefinitely.
- All live trading remains disabled until the required legal, security, operational, and independent review gates have passed.

## Environment

Configure server-only values in Vercel encrypted environment variables:

- `DATABASE_URL`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `SUPER_ADMIN_USER_IDS`
- `ADMIN_USER_IDS` (optional)
- Email/SMS provider credentials only when the corresponding delivery feature is implemented and tested.

Never commit secrets or expose them through `NEXT_PUBLIC_*` variables.

A change to `SUPER_ADMIN_USER_IDS` applies only to deployments built after that environment-variable change. After updating the allowlist, trigger a new production deployment and verify that the intended account is active in the database before treating founder access as enabled. The allowlist must contain exactly one user ID.

## Account entry updates

- Sign in with either the registered username or registered email address.
- Passwords must be 12–72 printable ASCII characters and include at least one letter and one digit; punctuation is supported.
- Phone/SMS authentication is not enabled until a verified SMS provider is configured and tested.
