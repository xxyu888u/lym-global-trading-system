-- LYM financial ledger posting foundation.
-- This migration adds immutable execution references and concurrency-safe balance checks.
-- It does not create funds, connect to a bank/payment rail, or enable live trading.

CREATE UNIQUE INDEX IF NOT EXISTS asset_accounts_system_asset_uq
  ON asset_accounts(system_code,asset_code) WHERE account_kind='system';
CREATE UNIQUE INDEX IF NOT EXISTS asset_accounts_user_asset_uq
  ON asset_accounts(owner_user_id,asset_code) WHERE account_kind='user';

INSERT INTO asset_accounts(account_kind,system_code,asset_code)
SELECT 'system',codes.system_code,d.asset_code
FROM asset_definitions d
CROSS JOIN (VALUES
  ('DEPOSIT_CLEARING'),
  ('WITHDRAWAL_PAYABLE'),
  ('FEE_REVENUE'),
  ('REFUND_CLEARING'),
  ('CUSTODY_SETTLEMENT'),
  ('TRADE_FEE_REVENUE'),
  ('TRADE_HOLD')
) AS codes(system_code)
WHERE d.status='active'
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS asset_withdrawal_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_approval_request_id uuid NOT NULL UNIQUE
    REFERENCES financial_operation_requests(id) ON DELETE RESTRICT,
  release_approval_request_id uuid NOT NULL UNIQUE
    REFERENCES financial_operation_requests(id) ON DELETE RESTRICT,
  asset_transaction_id uuid NOT NULL UNIQUE
    REFERENCES asset_transactions(id) ON DELETE RESTRICT,
  withdrawal_execution_reference varchar(160) NOT NULL UNIQUE,
  release_execution_reference varchar(160) NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  asset_code varchar(24) NOT NULL REFERENCES asset_definitions(asset_code),
  released_by text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  evidence_reference varchar(255) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION lym_asset_withdrawal_release_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_ASSET_WITHDRAWAL_RELEASES_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS asset_withdrawal_releases_immutable ON asset_withdrawal_releases;
CREATE TRIGGER asset_withdrawal_releases_immutable
BEFORE UPDATE OR DELETE ON asset_withdrawal_releases
FOR EACH ROW EXECUTE FUNCTION lym_asset_withdrawal_release_append_only();

CREATE TABLE IF NOT EXISTS asset_operation_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_request_id uuid NOT NULL UNIQUE
    REFERENCES financial_operation_requests(id) ON DELETE RESTRICT,
  asset_transaction_id uuid NOT NULL UNIQUE
    REFERENCES asset_transactions(id) ON DELETE RESTRICT,
  operation_type varchar(32) NOT NULL,
  payload_sha256 varchar(64) NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  executed_by text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  execution_reference varchar(160) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asset_operation_executions_created_idx
  ON asset_operation_executions(created_at DESC);

CREATE OR REPLACE FUNCTION lym_asset_operation_execution_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_ASSET_OPERATION_EXECUTIONS_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS asset_operation_executions_immutable ON asset_operation_executions;
CREATE TRIGGER asset_operation_executions_immutable
BEFORE UPDATE OR DELETE ON asset_operation_executions
FOR EACH ROW EXECUTE FUNCTION lym_asset_operation_execution_append_only();

CREATE TABLE IF NOT EXISTS trade_settlement_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_match_id uuid NOT NULL UNIQUE REFERENCES trade_matches(id) ON DELETE RESTRICT,
  approval_request_id uuid NOT NULL UNIQUE REFERENCES financial_operation_requests(id) ON DELETE RESTRICT,
  asset_transaction_id uuid NOT NULL UNIQUE REFERENCES asset_transactions(id) ON DELETE RESTRICT,
  fee_payer varchar(8) NOT NULL CHECK (fee_payer IN ('buyer','seller')),
  fee_rate_bps integer NOT NULL CHECK (fee_rate_bps=100),
  fee_amount_minor bigint NOT NULL CHECK (fee_amount_minor >= 0),
  executed_by text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_settlement_executions_created_idx
  ON trade_settlement_executions(created_at DESC);

CREATE OR REPLACE FUNCTION lym_trade_settlement_execution_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_TRADE_SETTLEMENT_EXECUTIONS_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS trade_settlement_executions_immutable ON trade_settlement_executions;
CREATE TRIGGER trade_settlement_executions_immutable
BEFORE UPDATE OR DELETE ON trade_settlement_executions
FOR EACH ROW EXECUTE FUNCTION lym_trade_settlement_execution_append_only();

-- Serialize concurrent postings touching the same accounts before evaluating
-- the aggregate balance. The existing deferred constraint trigger calls this
-- function at transaction commit, after all entries have been inserted.
CREATE OR REPLACE FUNCTION lym_assert_asset_transaction_balanced()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entry_count bigint;
BEGIN
  PERFORM a.id
    FROM asset_accounts a
    JOIN asset_ledger_entries e ON e.account_id=a.id
   WHERE e.transaction_id=NEW.id
   ORDER BY a.id
   FOR UPDATE OF a;

  SELECT count(*) INTO entry_count
    FROM asset_ledger_entries
   WHERE transaction_id=NEW.id;
  IF entry_count < 2 THEN
    RAISE EXCEPTION 'LYM_UNBALANCED_ASSET_TRANSACTION: at least two entries required' USING ERRCODE='23514';
  END IF;

  IF EXISTS (
    SELECT a.asset_code
      FROM asset_ledger_entries e
      JOIN asset_accounts a ON a.id=e.account_id
     WHERE e.transaction_id=NEW.id
     GROUP BY a.asset_code
    HAVING sum(e.amount_minor) <> 0
  ) THEN
    RAISE EXCEPTION 'LYM_UNBALANCED_ASSET_TRANSACTION: entries must balance per asset' USING ERRCODE='23514';
  END IF;

  IF EXISTS (
    SELECT a.id
      FROM asset_ledger_entries e
      JOIN asset_accounts a ON a.id=e.account_id
     WHERE e.transaction_id=NEW.id AND a.account_kind='user'
     GROUP BY a.id
    HAVING (
      SELECT COALESCE(sum(all_entries.amount_minor),0)
        FROM asset_ledger_entries all_entries
       WHERE all_entries.account_id=a.id
    ) < 0
  ) THEN
    RAISE EXCEPTION 'LYM_INSUFFICIENT_ASSET_BALANCE' USING ERRCODE='23514';
  END IF;

  IF EXISTS (
    SELECT a.id
      FROM asset_ledger_entries e
      JOIN asset_accounts a ON a.id=e.account_id
     WHERE e.transaction_id=NEW.id AND a.account_kind='system'
       AND a.system_code IN ('WITHDRAWAL_PAYABLE','TRADE_HOLD')
     GROUP BY a.id
    HAVING (
      SELECT COALESCE(sum(all_entries.amount_minor),0)
        FROM asset_ledger_entries all_entries
       WHERE all_entries.account_id=a.id
    ) < 0
  ) THEN
    RAISE EXCEPTION 'LYM_NEGATIVE_SYSTEM_RESERVE' USING ERRCODE='23514';
  END IF;

  RETURN NULL;
END;
$$;
