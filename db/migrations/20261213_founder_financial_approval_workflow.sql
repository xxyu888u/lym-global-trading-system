-- Founder-controlled financial operation approval records. No funds are moved by this schema.
CREATE TABLE IF NOT EXISTS financial_operation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key varchar(160) NOT NULL UNIQUE,
  requester_user_id text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  operation_type varchar(32) NOT NULL CHECK (operation_type IN ('deposit_credit','withdrawal','internal_transfer','fee_adjustment','refund','custody_release','settlement')),
  asset_code varchar(24) NOT NULL,
  amount numeric(38,18) NOT NULL CHECK (amount > 0),
  subject_user_id text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  beneficiary_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  operation_payload jsonb NOT NULL,
  payload_sha256 varchar(64) NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  evidence_reference varchar(255) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','expired','revoked','consumed')),
  approver_user_id text REFERENCES "user"(id) ON DELETE RESTRICT,
  decision_note text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  execution_reference varchar(160) UNIQUE,
  CHECK (approver_user_id IS NULL OR approver_user_id <> requester_user_id),
  CHECK ((status='pending' AND approver_user_id IS NULL AND decided_at IS NULL AND consumed_at IS NULL)
      OR (status IN ('approved','rejected','revoked','expired') AND decided_at IS NOT NULL AND consumed_at IS NULL)
      OR (status='consumed' AND approver_user_id IS NOT NULL AND decided_at IS NOT NULL AND consumed_at IS NOT NULL AND execution_reference IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS financial_operation_requests_status_idx
  ON financial_operation_requests(status,requested_at DESC);
CREATE INDEX IF NOT EXISTS financial_operation_requests_subject_idx
  ON financial_operation_requests(subject_user_id,requested_at DESC);

CREATE TABLE IF NOT EXISTS financial_operation_events (
  id bigserial PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES financial_operation_requests(id) ON DELETE RESTRICT,
  actor_user_id text REFERENCES "user"(id) ON DELETE RESTRICT,
  event_type varchar(48) NOT NULL,
  from_status varchar(16),
  to_status varchar(16),
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS financial_operation_events_request_idx
  ON financial_operation_events(request_id,id);

CREATE OR REPLACE FUNCTION lym_financial_event_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_FINANCIAL_EVENTS_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;

CREATE TRIGGER financial_operation_events_immutable
BEFORE UPDATE OR DELETE ON financial_operation_events
FOR EACH ROW EXECUTE FUNCTION lym_financial_event_append_only();

CREATE OR REPLACE FUNCTION lym_financial_request_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE allowed boolean := false;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.approver_user_id IS NOT NULL OR NEW.decided_at IS NOT NULL OR NEW.consumed_at IS NOT NULL THEN
      RAISE EXCEPTION 'LYM_FINANCIAL_REQUEST_MUST_START_PENDING' USING ERRCODE='23514';
    END IF;
    IF NEW.expires_at <= now() OR NEW.expires_at > now() + interval '7 days' THEN
      RAISE EXCEPTION 'LYM_FINANCIAL_REQUEST_EXPIRY_INVALID' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.request_key <> OLD.request_key
     OR NEW.requester_user_id <> OLD.requester_user_id
     OR NEW.operation_type <> OLD.operation_type
     OR NEW.asset_code <> OLD.asset_code
     OR NEW.amount <> OLD.amount
     OR NEW.subject_user_id <> OLD.subject_user_id
     OR NEW.beneficiary_snapshot <> OLD.beneficiary_snapshot
     OR NEW.operation_payload <> OLD.operation_payload
     OR NEW.payload_sha256 <> OLD.payload_sha256
     OR NEW.evidence_reference <> OLD.evidence_reference
     OR NEW.requested_at <> OLD.requested_at
     OR NEW.expires_at <> OLD.expires_at THEN
    RAISE EXCEPTION 'LYM_FINANCIAL_REQUEST_PAYLOAD_IMMUTABLE' USING ERRCODE='55000';
  END IF;

  IF NEW.status=OLD.status THEN
    RAISE EXCEPTION 'LYM_FINANCIAL_REQUEST_NOOP_UPDATE_FORBIDDEN' USING ERRCODE='55000';
  END IF;

  allowed := CASE OLD.status
    WHEN 'pending' THEN NEW.status IN ('approved','rejected','expired')
    WHEN 'approved' THEN NEW.status IN ('revoked','expired','consumed')
    ELSE false
  END;
  IF NOT allowed THEN
    RAISE EXCEPTION 'LYM_FINANCIAL_INVALID_STATE_TRANSITION' USING ERRCODE='23514';
  END IF;

  IF NEW.status IN ('approved','rejected','revoked','expired') THEN
    IF NEW.approver_user_id IS NULL OR NEW.decided_at IS NULL OR length(trim(COALESCE(NEW.decision_note,''))) < 10 THEN
      RAISE EXCEPTION 'LYM_FINANCIAL_DECISION_EVIDENCE_REQUIRED' USING ERRCODE='23514';
    END IF;
    IF NEW.approver_user_id = NEW.requester_user_id THEN
      RAISE EXCEPTION 'LYM_FINANCIAL_SELF_APPROVAL_FORBIDDEN' USING ERRCODE='23514';
    END IF;
  END IF;

  IF OLD.status='approved' AND (
       NEW.approver_user_id IS DISTINCT FROM OLD.approver_user_id
       OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
       OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
     ) THEN
    RAISE EXCEPTION 'LYM_FINANCIAL_APPROVAL_DECISION_IMMUTABLE' USING ERRCODE='55000';
  END IF;

  IF NEW.status='consumed' THEN
    IF OLD.status <> 'approved' OR NEW.consumed_at IS NULL OR NEW.execution_reference IS NULL THEN
      RAISE EXCEPTION 'LYM_FINANCIAL_APPROVAL_NOT_CONSUMABLE' USING ERRCODE='23514';
    END IF;
    IF NEW.approver_user_id IS DISTINCT FROM OLD.approver_user_id
       OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
       OR NEW.decision_note IS DISTINCT FROM OLD.decision_note THEN
      RAISE EXCEPTION 'LYM_FINANCIAL_APPROVAL_DECISION_IMMUTABLE' USING ERRCODE='55000';
    END IF;
  ELSIF NEW.consumed_at IS NOT NULL OR NEW.execution_reference IS NOT NULL THEN
    RAISE EXCEPTION 'LYM_FINANCIAL_EXECUTION_FIELDS_INVALID' USING ERRCODE='23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER financial_operation_request_guard
BEFORE INSERT OR UPDATE ON financial_operation_requests
FOR EACH ROW EXECUTE FUNCTION lym_financial_request_guard();

CREATE OR REPLACE FUNCTION lym_financial_request_audit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO financial_operation_events(request_id,actor_user_id,event_type,from_status,to_status,event_data)
    VALUES(NEW.id,NEW.requester_user_id,'financial.requested',NULL,NEW.status,
      jsonb_build_object('operation_type',NEW.operation_type,'asset_code',NEW.asset_code,'amount',NEW.amount::text,
        'subject_user_id',NEW.subject_user_id,'payload_sha256',NEW.payload_sha256,'evidence_reference',NEW.evidence_reference));
    RETURN NEW;
  END IF;
  INSERT INTO financial_operation_events(request_id,actor_user_id,event_type,from_status,to_status,event_data)
  VALUES(NEW.id,NEW.approver_user_id,'financial.'||NEW.status,OLD.status,NEW.status,
    jsonb_build_object('decision_note',NEW.decision_note,'execution_reference',NEW.execution_reference));
  RETURN NEW;
END;
$$;

CREATE TRIGGER financial_operation_request_audit_insert
AFTER INSERT ON financial_operation_requests
FOR EACH ROW EXECUTE FUNCTION lym_financial_request_audit();

CREATE TRIGGER financial_operation_request_audit_update
AFTER UPDATE ON financial_operation_requests
FOR EACH ROW EXECUTE FUNCTION lym_financial_request_audit();