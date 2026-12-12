-- LYM paid membership entitlements.
-- Payment webhooks must create/update these rows only after independently verified payment.
CREATE TABLE IF NOT EXISTS membership_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  tier VARCHAR(20) NOT NULL CHECK (tier IN ('daily','monthly','yearly','lifetime')),
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','revoked','pending')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  payment_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((tier = 'lifetime' AND expires_at IS NULL) OR tier <> 'lifetime')
);
CREATE INDEX IF NOT EXISTS membership_entitlements_user_status_idx
  ON membership_entitlements(user_id,status,expires_at DESC);
