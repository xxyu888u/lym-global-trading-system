-- Privacy-preserving, database-backed rate limiting for public advertiser inquiries.
-- Only a SHA-256 fingerprint is stored; raw email addresses and IP addresses are not stored here.
CREATE TABLE IF NOT EXISTS ad_submission_limits (
  fingerprint CHAR(64) PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submission_count INTEGER NOT NULL DEFAULT 0 CHECK (submission_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
