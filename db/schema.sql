CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS ad_inquiries (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 company_name VARCHAR(160) NOT NULL,
 contact_email VARCHAR(254) NOT NULL,
 placement VARCHAR(80) NOT NULL,
 message TEXT NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 reviewed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ad_inquiries_status_created_idx ON ad_inquiries(status,created_at DESC);

CREATE TABLE IF NOT EXISTS audit_events (
 id BIGSERIAL PRIMARY KEY,
 event_type VARCHAR(80) NOT NULL,
 subject_id UUID,
 metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Identity is provisioned by a future trusted authentication provider.
-- No passwords, sessions, or self-service role assignment are stored here.
CREATE TABLE IF NOT EXISTS member_profiles (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 auth_subject VARCHAR(255) NOT NULL UNIQUE,
 email VARCHAR(254),
 display_name VARCHAR(100),
 role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin')),
 status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS member_profiles_status_created_idx ON member_profiles(status,created_at DESC);

-- Reporting ledger only. Entries are recorded after independently verified events;
-- this table does not move funds, collect payments, or represent user balances.
CREATE TABLE IF NOT EXISTS revenue_entries (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 source_type VARCHAR(40) NOT NULL CHECK(source_type IN ('advertising','platform_service','other')),
 source_reference VARCHAR(255),
 amount_minor BIGINT NOT NULL CHECK(amount_minor >= 0),
 currency CHAR(3) NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','recognized','void')),
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS revenue_entries_status_date_idx ON revenue_entries(status,occurred_at DESC);
