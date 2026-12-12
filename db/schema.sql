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
