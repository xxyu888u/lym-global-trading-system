-- Add a lightweight advertiser sales pipeline without changing existing inquiry statuses.
-- "won" means commercially agreed; it does NOT mean paid or recognized revenue.
CREATE TABLE IF NOT EXISTS ad_sales_pipeline (
  ad_inquiry_id BIGINT PRIMARY KEY REFERENCES ad_inquiries(id) ON DELETE CASCADE,
  stage VARCHAR(20) NOT NULL DEFAULT 'new'
    CHECK (stage IN ('new','contacted','quoted','won','lost')),
  quote_amount_minor BIGINT CHECK (quote_amount_minor IS NULL OR quote_amount_minor >= 0),
  quote_currency CHAR(3) NOT NULL DEFAULT 'USD'
    CHECK (quote_currency ~ '^[A-Z]{3}$'),
  internal_notes TEXT,
  next_follow_up_at TIMESTAMPTZ,
  updated_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ad_sales_pipeline_stage_followup_idx
  ON ad_sales_pipeline(stage, next_follow_up_at);
