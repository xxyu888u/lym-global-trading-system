-- Evidence-based risk reports. Reporting never freezes an account.
-- Only the unique founder may approve a pending case and suspend the target account.
CREATE TABLE IF NOT EXISTS risk_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  reporter_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  category VARCHAR(40) NOT NULL CHECK (category IN ('suspected_fraud','sanctions_risk','abuse','other')),
  evidence_summary TEXT NOT NULL CHECK (char_length(evidence_summary) BETWEEN 20 AND 4000),
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decision_note TEXT,
  decided_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (subject_user_id <> reporter_user_id),
  CHECK ((status = 'pending' AND decided_at IS NULL AND decided_by IS NULL)
      OR (status IN ('approved','rejected') AND decided_at IS NOT NULL AND decided_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS risk_cases_status_created_idx ON risk_cases(status,created_at DESC);
CREATE INDEX IF NOT EXISTS risk_cases_subject_created_idx ON risk_cases(subject_user_id,created_at DESC);
