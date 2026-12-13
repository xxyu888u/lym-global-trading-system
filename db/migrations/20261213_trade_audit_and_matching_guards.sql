-- LYM trading audit hardening and internal paper match records.
-- Apply only after review. This migration does not enable live execution.

CREATE OR REPLACE FUNCTION lym_trade_reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_TRADE_RECORD_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;

DROP TRIGGER IF EXISTS trade_order_events_immutable ON trade_order_events;
CREATE TRIGGER trade_order_events_immutable
BEFORE UPDATE OR DELETE ON trade_order_events
FOR EACH ROW EXECUTE FUNCTION lym_trade_reject_mutation();

DROP TRIGGER IF EXISTS trade_fills_immutable ON trade_fills;
CREATE TRIGGER trade_fills_immutable
BEFORE UPDATE OR DELETE ON trade_fills
FOR EACH ROW EXECUTE FUNCTION lym_trade_reject_mutation();

DROP TRIGGER IF EXISTS trade_risk_decisions_immutable ON trade_risk_decisions;
CREATE TRIGGER trade_risk_decisions_immutable
BEFORE UPDATE OR DELETE ON trade_risk_decisions
FOR EACH ROW EXECUTE FUNCTION lym_trade_reject_mutation();

CREATE UNIQUE INDEX IF NOT EXISTS trade_risk_decisions_order_once_idx
  ON trade_risk_decisions(order_id);

CREATE OR REPLACE FUNCTION lym_trade_risk_insert_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE current_status text;
BEGIN
  SELECT status INTO current_status FROM trade_orders WHERE id=NEW.order_id FOR UPDATE;
  IF NOT FOUND OR current_status <> 'pending_risk' THEN
    RAISE EXCEPTION 'LYM_RISK_DECISION_REQUIRES_PENDING_ORDER' USING ERRCODE='55000';
  END IF;
  IF NEW.decision='allow' AND NOT (NEW.data_consistent AND NEW.evidence_complete AND NEW.logs_complete AND NEW.tools_healthy) THEN
    RAISE EXCEPTION 'LYM_RISK_ALLOW_REQUIRES_COMPLETE_EVIDENCE' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trade_risk_decision_insert_guard
BEFORE INSERT ON trade_risk_decisions
FOR EACH ROW EXECUTE FUNCTION lym_trade_risk_insert_guard();

CREATE OR REPLACE FUNCTION lym_trade_order_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE allowed boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.execution_mode <> 'paper' THEN
      RAISE EXCEPTION 'LYM_LIVE_EXECUTION_DISABLED' USING ERRCODE='55000';
    END IF;
    IF NEW.status NOT IN ('draft','pending_risk') OR NEW.risk_decision_id IS NOT NULL THEN
      RAISE EXCEPTION 'LYM_ORDER_MUST_START_BEFORE_RISK_APPROVAL' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.execution_mode <> 'paper' OR OLD.execution_mode <> 'paper' THEN
    RAISE EXCEPTION 'LYM_LIVE_EXECUTION_DISABLED' USING ERRCODE='55000';
  END IF;

  IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id
     OR NEW.instrument_id <> OLD.instrument_id
     OR NEW.client_order_id <> OLD.client_order_id
     OR NEW.venue_order_id IS DISTINCT FROM OLD.venue_order_id
     OR NEW.side <> OLD.side OR NEW.order_type <> OLD.order_type
     OR NEW.quantity <> OLD.quantity OR NEW.limit_price IS DISTINCT FROM OLD.limit_price
     OR NEW.time_in_force <> OLD.time_in_force
     OR NEW.idempotency_key <> OLD.idempotency_key
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'LYM_ORDER_CORE_FIELDS_IMMUTABLE' USING ERRCODE='55000';
  END IF;

  IF NEW.status = OLD.status THEN
    IF NEW.risk_decision_id IS DISTINCT FROM OLD.risk_decision_id
       OR NEW.rejection_code IS DISTINCT FROM OLD.rejection_code THEN
      RAISE EXCEPTION 'LYM_ORDER_AUDIT_FIELDS_REQUIRE_STATE_TRANSITION' USING ERRCODE='55000';
    END IF;
    RETURN NEW;
  END IF;

  allowed := CASE OLD.status
    WHEN 'draft' THEN NEW.status IN ('pending_risk','rejected','failed')
    WHEN 'pending_risk' THEN NEW.status IN ('accepted','awaiting_founder_approval','rejected','failed')
    WHEN 'awaiting_founder_approval' THEN NEW.status IN ('accepted','rejected','expired','failed')
    WHEN 'accepted' THEN NEW.status IN ('partially_filled','filled','cancel_pending','canceled','expired','failed')
    WHEN 'partially_filled' THEN NEW.status IN ('partially_filled','filled','cancel_pending','canceled','failed')
    WHEN 'cancel_pending' THEN NEW.status IN ('canceled','partially_filled','filled','failed')
    ELSE false
  END;

  IF NOT allowed THEN
    RAISE EXCEPTION 'LYM_INVALID_ORDER_STATE_TRANSITION' USING ERRCODE='23514';
  END IF;

  IF OLD.risk_decision_id IS NOT NULL AND NEW.risk_decision_id IS DISTINCT FROM OLD.risk_decision_id THEN
    RAISE EXCEPTION 'LYM_ORDER_RISK_DECISION_IMMUTABLE' USING ERRCODE='55000';
  END IF;
  IF NEW.status IN ('accepted','partially_filled','filled') THEN
    IF NEW.risk_decision_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM trade_risk_decisions rd
       WHERE rd.id=NEW.risk_decision_id AND rd.order_id=NEW.id
         AND rd.decision='allow' AND rd.data_consistent AND rd.evidence_complete
         AND rd.logs_complete AND rd.tools_healthy
    ) THEN
      RAISE EXCEPTION 'LYM_ORDER_REQUIRES_COMPLETE_ALLOW_DECISION' USING ERRCODE='55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trade_order_guard ON trade_orders;
CREATE TRIGGER trade_order_guard
BEFORE INSERT OR UPDATE ON trade_orders
FOR EACH ROW EXECUTE FUNCTION lym_trade_order_guard();

CREATE OR REPLACE FUNCTION lym_trade_order_audit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO trade_order_events(order_id,actor_user_id,event_type,from_status,to_status,event_data)
    VALUES(NEW.id,NEW.user_id,'order.created',NULL,NEW.status,
      jsonb_build_object('execution_mode','paper','side',NEW.side,'order_type',NEW.order_type,'quantity',NEW.quantity::text,'instrument_id',NEW.instrument_id));
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO trade_order_events(order_id,actor_user_id,event_type,from_status,to_status,event_data)
    VALUES(NEW.id,NULL,'order.status_changed',OLD.status,NEW.status,
      jsonb_build_object('execution_mode','paper','risk_decision_id',NEW.risk_decision_id,'rejection_code',NEW.rejection_code));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trade_order_audit_insert ON trade_orders;
CREATE TRIGGER trade_order_audit_insert
AFTER INSERT ON trade_orders
FOR EACH ROW EXECUTE FUNCTION lym_trade_order_audit();

DROP TRIGGER IF EXISTS trade_order_audit_update ON trade_orders;
CREATE TRIGGER trade_order_audit_update
AFTER UPDATE ON trade_orders
FOR EACH ROW EXECUTE FUNCTION lym_trade_order_audit();

CREATE TABLE IF NOT EXISTS trade_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_code varchar(40) NOT NULL DEFAULT 'LYM_INTERNAL',
  venue_execution_id varchar(160) NOT NULL UNIQUE,
  instrument_id uuid NOT NULL REFERENCES trade_instruments(id) ON DELETE RESTRICT,
  maker_order_id uuid NOT NULL REFERENCES trade_orders(id) ON DELETE RESTRICT,
  taker_order_id uuid NOT NULL REFERENCES trade_orders(id) ON DELETE RESTRICT,
  price numeric(38,18) NOT NULL CHECK (price > 0),
  quantity numeric(38,18) NOT NULL CHECK (quantity > 0),
  quote_notional numeric(38,18) NOT NULL CHECK (quote_notional > 0),
  fee_rate_bps integer NOT NULL DEFAULT 100 CHECK (fee_rate_bps = 100),
  fee_amount numeric(38,18) NOT NULL CHECK (fee_amount >= 0),
  fee_payer_policy varchar(12) NOT NULL CHECK (fee_payer_policy IN ('buyer','seller','split','unassigned')),
  execution_mode varchar(12) NOT NULL DEFAULT 'paper' CHECK (execution_mode = 'paper'),
  executed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (maker_order_id <> taker_order_id),
  CHECK (abs(quote_notional - price * quantity) < 0.000000000000000001),
  CHECK (fee_amount = ceil(quote_notional * fee_rate_bps / 10000 * 1000000000000000000) / 1000000000000000000)
);

CREATE INDEX IF NOT EXISTS trade_matches_maker_idx ON trade_matches(maker_order_id, executed_at);
CREATE INDEX IF NOT EXISTS trade_matches_taker_idx ON trade_matches(taker_order_id, executed_at);

CREATE OR REPLACE FUNCTION lym_trade_match_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE maker trade_orders%ROWTYPE;
DECLARE taker trade_orders%ROWTYPE;
DECLARE instrument_status text;
DECLARE maker_filled numeric(38,18);
DECLARE taker_filled numeric(38,18);
DECLARE maker_risk boolean;
DECLARE taker_risk boolean;
BEGIN
  IF NEW.execution_mode <> 'paper' THEN
    RAISE EXCEPTION 'LYM_LIVE_EXECUTION_DISABLED' USING ERRCODE='55000';
  END IF;

  -- Lock both order rows in deterministic UUID order to reduce deadlock risk.
  PERFORM 1 FROM trade_orders
   WHERE id IN (NEW.maker_order_id,NEW.taker_order_id)
   ORDER BY id FOR UPDATE;

  SELECT * INTO maker FROM trade_orders WHERE id=NEW.maker_order_id;
  SELECT * INTO taker FROM trade_orders WHERE id=NEW.taker_order_id;
  IF maker.id IS NULL OR taker.id IS NULL THEN
    RAISE EXCEPTION 'LYM_MATCH_ORDER_NOT_FOUND' USING ERRCODE='23503';
  END IF;
  IF maker.user_id = taker.user_id THEN
    RAISE EXCEPTION 'LYM_SELF_TRADE_PREVENTED' USING ERRCODE='23514';
  END IF;
  IF maker.instrument_id <> taker.instrument_id OR maker.instrument_id <> NEW.instrument_id THEN
    RAISE EXCEPTION 'LYM_MATCH_INSTRUMENT_MISMATCH' USING ERRCODE='23514';
  END IF;
  IF maker.side = taker.side THEN
    RAISE EXCEPTION 'LYM_MATCH_SIDES_MUST_OPPOSE' USING ERRCODE='23514';
  END IF;
  IF maker.execution_mode <> 'paper' OR taker.execution_mode <> 'paper'
     OR maker.order_type <> 'limit' OR taker.order_type <> 'limit'
     OR maker.status NOT IN ('accepted','partially_filled')
     OR taker.status NOT IN ('accepted','partially_filled') THEN
    RAISE EXCEPTION 'LYM_MATCH_ORDER_NOT_EXECUTABLE' USING ERRCODE='55000';
  END IF;
  IF (maker.side='buy' AND maker.limit_price < NEW.price)
     OR (maker.side='sell' AND maker.limit_price > NEW.price)
     OR (taker.side='buy' AND taker.limit_price < NEW.price)
     OR (taker.side='sell' AND taker.limit_price > NEW.price) THEN
    RAISE EXCEPTION 'LYM_MATCH_PRICE_OUTSIDE_LIMIT' USING ERRCODE='23514';
  END IF;

  SELECT status INTO instrument_status FROM trade_instruments
   WHERE id=NEW.instrument_id AND status='active' AND live_enabled=false;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LYM_INSTRUMENT_NOT_ACTIVE' USING ERRCODE='55000';
  END IF;

  SELECT EXISTS(SELECT 1 FROM trade_risk_decisions
    WHERE order_id=maker.id AND decision='allow' AND data_consistent AND evidence_complete AND logs_complete AND tools_healthy)
    INTO maker_risk;
  SELECT EXISTS(SELECT 1 FROM trade_risk_decisions
    WHERE order_id=taker.id AND decision='allow' AND data_consistent AND evidence_complete AND logs_complete AND tools_healthy)
    INTO taker_risk;
  IF NOT maker_risk OR NOT taker_risk THEN
    RAISE EXCEPTION 'LYM_MATCH_RISK_APPROVAL_MISSING' USING ERRCODE='55000';
  END IF;

  SELECT COALESCE(sum(quantity),0) INTO maker_filled
    FROM trade_matches WHERE maker_order_id=maker.id OR taker_order_id=maker.id;
  SELECT COALESCE(sum(quantity),0) INTO taker_filled
    FROM trade_matches WHERE maker_order_id=taker.id OR taker_order_id=taker.id;
  IF maker_filled + NEW.quantity > maker.quantity OR taker_filled + NEW.quantity > taker.quantity THEN
    RAISE EXCEPTION 'LYM_MATCH_EXCEEDS_REMAINING_ORDER' USING ERRCODE='23514';
  END IF;
  IF NEW.quote_notional <> NEW.price * NEW.quantity THEN
    RAISE EXCEPTION 'LYM_MATCH_NOTIONAL_MISMATCH' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trade_match_guard ON trade_matches;
CREATE TRIGGER trade_match_guard
BEFORE INSERT ON trade_matches
FOR EACH ROW EXECUTE FUNCTION lym_trade_match_guard();

CREATE OR REPLACE FUNCTION lym_trade_match_apply() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE oid uuid;
DECLARE total_filled numeric(38,18);
DECLARE order_qty numeric(38,18);
BEGIN
  FOREACH oid IN ARRAY ARRAY[NEW.maker_order_id,NEW.taker_order_id] LOOP
    SELECT quantity INTO order_qty FROM trade_orders WHERE id=oid;
    SELECT COALESCE(sum(quantity),0) INTO total_filled
      FROM trade_matches WHERE maker_order_id=oid OR taker_order_id=oid;
    UPDATE trade_orders
       SET status=CASE WHEN total_filled >= order_qty THEN 'filled' ELSE 'partially_filled' END,
           updated_at=now()
     WHERE id=oid AND status IN ('accepted','partially_filled');
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trade_match_apply ON trade_matches;
CREATE TRIGGER trade_match_apply
AFTER INSERT ON trade_matches
FOR EACH ROW EXECUTE FUNCTION lym_trade_match_apply();

DROP TRIGGER IF EXISTS trade_matches_immutable ON trade_matches;
CREATE TRIGGER trade_matches_immutable
BEFORE UPDATE OR DELETE ON trade_matches
FOR EACH ROW EXECUTE FUNCTION lym_trade_reject_mutation();

-- The migration intentionally does not enable RLS or grant application roles.
-- RLS requires a separately reviewed application-role/session-variable design.
