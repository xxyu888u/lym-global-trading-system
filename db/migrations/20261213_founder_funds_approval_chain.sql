-- Exact-scope Founder approval requests for future real-money operations.
-- This adds an approval ledger only; it does not move funds or enable live trading.

CREATE TABLE IF NOT EXISTS funds_action_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  action_type varchar(32) NOT NULL CHECK (action_type IN (
    'deposit_credit','withdrawal','payout','transfer','refund',
    'balance_adjustment','custody_account_change','treasury_movement',
    'settlement','asset_freeze','asset_unfreeze','live_trading_enable'
  )),
  amount numeric(38,18) CHECK (amount IS NULL OR amount > 0),
  asset_code varchar(24),
  source_account varchar(160),
  destination_account varchar(160),
  beneficiary varchar(255),
  reason text NOT NULL CHECK (length(trim(reason)) >= 10),
  evidence_reference varchar(255) NOT NULL CHECK (length(trim(evidence_reference)) >= 8),
  scope jsonb NOT NULL,
  scope_hash char(64) NOT NULL CHECK (scope_hash ~ '^[a-f0-9]{64}$'),
  idempotency_key varchar(160) NOT NULL UNIQUE,
  status varchar(12) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','expired','revoked','consumed')),
  approved_by text REFERENCES "user"(id) ON DELETE RESTRICT,
  decision_note text,
  decided_at timestamptz,
  expires_at timestamptz NOT NULL,
  consumed_by text REFERENCES "user"(id) ON DELETE RESTRICT,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (approved_by IS NULL OR approved_by <> requested_by),
  CHECK (
    (status='pending' AND approved_by IS NULL AND decided_at IS NULL AND consumed_by IS NULL AND consumed_at IS NULL)
    OR (status IN ('approved','rejected','expired','revoked') AND decided_at IS NOT NULL AND consumed_by IS NULL AND consumed_at IS NULL)
    OR (status='consumed' AND approved_by IS NOT NULL AND decided_at IS NOT NULL AND consumed_by=approved_by AND consumed_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS funds_action_requests_status_idx
  ON funds_action_requests(status,expires_at,created_at DESC);
CREATE INDEX IF NOT EXISTS funds_action_requests_requester_idx
  ON funds_action_requests(requested_by,created_at DESC);

CREATE TABLE IF NOT EXISTS funds_action_events (
  id bigserial PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES funds_action_requests(id) ON DELETE RESTRICT,
  actor_user_id text REFERENCES "user"(id) ON DELETE RESTRICT,
  event_type varchar(40) NOT NULL,
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS funds_action_events_request_idx
  ON funds_action_events(request_id,id);

CREATE OR REPLACE FUNCTION lym_funds_event_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_FUNDS_EVENTS_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS funds_action_events_immutable ON funds_action_events;
CREATE TRIGGER funds_action_events_immutable
BEFORE UPDATE OR DELETE ON funds_action_events
FOR EACH ROW EXECUTE FUNCTION lym_funds_event_immutable();

CREATE OR REPLACE FUNCTION lym_funds_request_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.approved_by IS NOT NULL OR NEW.decided_at IS NOT NULL THEN
      RAISE EXCEPTION 'LYM_FUNDS_REQUEST_MUST_START_PENDING' USING ERRCODE='55000';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id <> OLD.id OR NEW.requested_by <> OLD.requested_by
     OR NEW.action_type <> OLD.action_type OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.asset_code IS DISTINCT FROM OLD.asset_code
     OR NEW.source_account IS DISTINCT FROM OLD.source_account
     OR NEW.destination_account IS DISTINCT FROM OLD.destination_account
     OR NEW.beneficiary IS DISTINCT FROM OLD.beneficiary
     OR NEW.reason <> OLD.reason OR NEW.evidence_reference <> OLD.evidence_reference
     OR NEW.scope <> OLD.scope OR NEW.scope_hash <> OLD.scope_hash
     OR NEW.idempotency_key <> OLD.idempotency_key
     OR NEW.expires_at <> OLD.expires_at OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'LYM_FUNDS_APPROVAL_SCOPE_IMMUTABLE' USING ERRCODE='55000';
  END IF;

  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status='pending' AND NEW.status IN ('approved','rejected','expired','revoked') THEN
    IF NEW.decided_at IS NULL THEN
      RAISE EXCEPTION 'LYM_FUNDS_DECISION_TIMESTAMP_REQUIRED' USING ERRCODE='23514';
    END IF;
    IF NEW.status='approved' AND (NEW.approved_by IS NULL OR NEW.approved_by=NEW.requested_by) THEN
      RAISE EXCEPTION 'LYM_FUNDS_SELF_APPROVAL_FORBIDDEN' USING ERRCODE='23514';
    END IF;
    INSERT INTO funds_action_events(request_id,actor_user_id,event_type,event_data)
    VALUES(NEW.id,NEW.approved_by,
      CASE NEW.status WHEN 'approved' THEN 'funds_action.approved' ELSE 'funds_action.'||NEW.status END,
      jsonb_build_object('decision_note',NEW.decision_note,'scope_hash',NEW.scope_hash));
    RETURN NEW;
  END IF;

  IF OLD.status='approved' AND NEW.status='consumed' THEN
    IF NEW.consumed_at IS NULL OR NEW.consumed_by IS NULL OR NEW.consumed_by <> NEW.approved_by THEN
      RAISE EXCEPTION 'LYM_FUNDS_APPROVAL_CONSUMPTION_INVALID' USING ERRCODE='23514';
    END IF;
    INSERT INTO funds_action_events(request_id,actor_user_id,event_type,event_data)
    VALUES(NEW.id,NEW.consumed_by,'funds_action.consumed',
      jsonb_build_object('scope_hash',NEW.scope_hash));
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'LYM_FUNDS_INVALID_STATE_TRANSITION' USING ERRCODE='23514';
END;
$$;

DROP TRIGGER IF EXISTS funds_action_request_guard ON funds_action_requests;
CREATE TRIGGER funds_action_request_guard
BEFORE INSERT OR UPDATE ON funds_action_requests
FOR EACH ROW EXECUTE FUNCTION lym_funds_request_guard();

CREATE OR REPLACE FUNCTION lym_funds_request_created_event() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO funds_action_events(request_id,actor_user_id,event_type,event_data)
  VALUES(NEW.id,NEW.requested_by,'funds_action.requested',
    jsonb_build_object('action_type',NEW.action_type,'scope_hash',NEW.scope_hash,'amount',NEW.amount::text,'asset_code',NEW.asset_code));
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS funds_action_request_created_event ON funds_action_requests;
CREATE TRIGGER funds_action_request_created_event
AFTER INSERT ON funds_action_requests
FOR EACH ROW EXECUTE FUNCTION lym_funds_request_created_event();
