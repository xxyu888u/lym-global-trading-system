-- LYM secure order-management core.
-- Creates order lifecycle and risk/audit records only. No exchange connector,
-- payment rail, custody operation, customer balance, or live execution is enabled.

CREATE TABLE IF NOT EXISTS trade_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_code varchar(40) NOT NULL,
  instrument_code varchar(80) NOT NULL,
  base_asset varchar(24) NOT NULL,
  quote_asset varchar(24) NOT NULL,
  instrument_type varchar(24) NOT NULL CHECK (instrument_type IN ('spot','derivative','prediction')),
  status varchar(20) NOT NULL DEFAULT 'inactive' CHECK (status IN ('active','inactive','halted')),
  live_enabled boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venue_code, instrument_code),
  CHECK (live_enabled = false)
);

CREATE TABLE IF NOT EXISTS trade_accounts (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE RESTRICT,
  paper_trading_enabled boolean NOT NULL DEFAULT true,
  live_trading_enabled boolean NOT NULL DEFAULT false,
  account_status varchar(20) NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','restricted','closed')),
  live_approval_reference uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (live_trading_enabled = false)
);

CREATE TABLE IF NOT EXISTS trade_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  instrument_id uuid NOT NULL REFERENCES trade_instruments(id) ON DELETE RESTRICT,
  client_order_id varchar(128) NOT NULL,
  venue_order_id varchar(160),
  execution_mode varchar(12) NOT NULL DEFAULT 'paper' CHECK (execution_mode IN ('paper','live')),
  side varchar(8) NOT NULL CHECK (side IN ('buy','sell')),
  order_type varchar(16) NOT NULL CHECK (order_type IN ('market','limit','stop','stop_limit')),
  quantity numeric(38,18) NOT NULL CHECK (quantity > 0),
  limit_price numeric(38,18) CHECK (limit_price IS NULL OR limit_price > 0),
  status varchar(32) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_risk','awaiting_founder_approval','accepted','partially_filled','filled','cancel_pending','canceled','rejected','expired','failed')),
  time_in_force varchar(8) NOT NULL DEFAULT 'GTC' CHECK (time_in_force IN ('GTC','IOC','FOK','GTD')),
  risk_decision_id uuid,
  idempotency_key varchar(160) NOT NULL,
  rejection_code varchar(80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, client_order_id),
  UNIQUE (idempotency_key),
  CHECK ((order_type IN ('market','stop') AND limit_price IS NULL) OR (order_type IN ('limit','stop_limit') AND limit_price IS NOT NULL)),
  CHECK (execution_mode = 'paper')
);
CREATE INDEX IF NOT EXISTS trade_orders_user_created_idx ON trade_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS trade_orders_status_created_idx ON trade_orders(status, created_at);
CREATE INDEX IF NOT EXISTS trade_orders_instrument_created_idx ON trade_orders(instrument_id, created_at DESC);

CREATE TABLE IF NOT EXISTS trade_risk_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES trade_orders(id) ON DELETE RESTRICT,
  decision varchar(12) NOT NULL CHECK (decision IN ('allow','reject','halt')),
  reason_codes jsonb NOT NULL,
  evidence_snapshot jsonb NOT NULL,
  data_consistent boolean NOT NULL,
  evidence_complete boolean NOT NULL,
  logs_complete boolean NOT NULL,
  tools_healthy boolean NOT NULL,
  evaluated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (decision <> 'allow' OR (data_consistent AND evidence_complete AND logs_complete AND tools_healthy))
);
CREATE INDEX IF NOT EXISTS trade_risk_decisions_order_idx ON trade_risk_decisions(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS trade_order_events (
  id bigserial PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES trade_orders(id) ON DELETE RESTRICT,
  actor_user_id text REFERENCES "user"(id) ON DELETE RESTRICT,
  event_type varchar(48) NOT NULL,
  from_status varchar(32),
  to_status varchar(32),
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_order_events_order_idx ON trade_order_events(order_id, id);

CREATE TABLE IF NOT EXISTS trade_fills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES trade_orders(id) ON DELETE RESTRICT,
  venue_code varchar(40) NOT NULL,
  venue_execution_id varchar(160) NOT NULL,
  execution_mode varchar(12) NOT NULL CHECK (execution_mode IN ('paper','live')),
  quantity numeric(38,18) NOT NULL CHECK (quantity > 0),
  price numeric(38,18) NOT NULL CHECK (price > 0),
  fee_amount numeric(38,18) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  fee_asset varchar(24),
  executed_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venue_code, venue_execution_id),
  CHECK (execution_mode = 'paper')
);

CREATE TABLE IF NOT EXISTS trade_live_approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  approved_by text REFERENCES "user"(id) ON DELETE RESTRICT,
  scope jsonb NOT NULL,
  evidence_reference varchar(255),
  status varchar(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','expired','revoked')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  expires_at timestamptz,
  decision_note text,
  CHECK (approved_by IS NULL OR approved_by <> requested_by),
  CHECK ((status = 'pending' AND approved_by IS NULL AND decided_at IS NULL)
      OR (status <> 'pending' AND decided_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS trade_live_approval_status_idx ON trade_live_approval_requests(status, requested_at DESC);

CREATE TABLE IF NOT EXISTS trade_system_controls (
  singleton_id smallint PRIMARY KEY DEFAULT 1 CHECK (singleton_id = 1),
  live_execution_enabled boolean NOT NULL DEFAULT false,
  kill_switch_engaged boolean NOT NULL DEFAULT true,
  halt_reason text NOT NULL DEFAULT 'Live execution disabled pending independent release verification',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (live_execution_enabled = false),
  CHECK (kill_switch_engaged = true)
);
INSERT INTO trade_system_controls(singleton_id) VALUES (1) ON CONFLICT (singleton_id) DO NOTHING;
