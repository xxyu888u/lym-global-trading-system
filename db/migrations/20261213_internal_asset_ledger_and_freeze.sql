-- LYM internal asset ledger and founder-controlled asset freeze.
-- This migration creates zero-balance accounts only; it does not create or imply customer funds.

CREATE TABLE IF NOT EXISTS user_asset_controls (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE RESTRICT,
  is_frozen boolean NOT NULL DEFAULT false,
  freeze_reason text,
  frozen_by text REFERENCES "user"(id) ON DELETE RESTRICT,
  frozen_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  version bigint NOT NULL DEFAULT 0,
  CHECK ((is_frozen = false AND freeze_reason IS NULL AND frozen_by IS NULL AND frozen_at IS NULL)
      OR (is_frozen = true AND length(trim(freeze_reason)) >= 10 AND frozen_by IS NOT NULL AND frozen_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS asset_definitions (
  asset_code varchar(24) PRIMARY KEY CHECK (asset_code ~ '^[A-Z0-9._-]{2,24}
  account_kind text NOT NULL CHECK (account_kind IN ('user','system')),
  owner_user_id text REFERENCES "user"(id) ON DELETE RESTRICT,
  system_code text,
  asset_code varchar(24) NOT NULL REFERENCES asset_definitions(asset_code),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((account_kind='user' AND owner_user_id IS NOT NULL AND system_code IS NULL)
      OR (account_kind='system' AND owner_user_id IS NULL AND system_code IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS asset_accounts_user_asset_uq ON asset_accounts(owner_user_id,asset_code) WHERE account_kind='user';
CREATE UNIQUE INDEX IF NOT EXISTS asset_accounts_system_asset_uq ON asset_accounts(system_code,asset_code) WHERE account_kind='system';

CREATE TABLE IF NOT EXISTS asset_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key varchar(160) NOT NULL UNIQUE,
  transaction_type text NOT NULL CHECK (transaction_type IN ('deposit','withdrawal','transfer','adjustment','fee','reversal')),
  external_reference varchar(255),
  created_by text REFERENCES "user"(id) ON DELETE RESTRICT,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS asset_ledger_entries (
  id bigserial PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES asset_transactions(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES asset_accounts(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asset_ledger_account_created_idx ON asset_ledger_entries(account_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS asset_ledger_transaction_idx ON asset_ledger_entries(transaction_id);

CREATE OR REPLACE FUNCTION lym_reject_frozen_asset_posting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id text; account_kind_value text; frozen boolean;
BEGIN
  SELECT owner_user_id,account_kind INTO owner_id,account_kind_value
  FROM asset_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LYM_ASSET_ACCOUNT_NOT_FOUND' USING ERRCODE='23503';
  END IF;
  IF account_kind_value='user' THEN
    SELECT is_frozen INTO frozen FROM user_asset_controls WHERE user_id=owner_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'LYM_ASSET_CONTROL_MISSING' USING ERRCODE='55000';
    END IF;
    IF frozen THEN
      RAISE EXCEPTION 'LYM_ASSETS_FROZEN' USING ERRCODE='55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS asset_ledger_frozen_guard ON asset_ledger_entries;
CREATE TRIGGER asset_ledger_frozen_guard BEFORE INSERT ON asset_ledger_entries FOR EACH ROW EXECUTE FUNCTION lym_reject_frozen_asset_posting();

CREATE OR REPLACE FUNCTION lym_reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_LEDGER_IS_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS asset_ledger_immutable ON asset_ledger_entries;
CREATE TRIGGER asset_ledger_immutable BEFORE UPDATE OR DELETE ON asset_ledger_entries FOR EACH ROW EXECUTE FUNCTION lym_reject_ledger_mutation();
DROP TRIGGER IF EXISTS asset_transactions_immutable ON asset_transactions;
CREATE TRIGGER asset_transactions_immutable BEFORE UPDATE OR DELETE ON asset_transactions FOR EACH ROW EXECUTE FUNCTION lym_reject_ledger_mutation();

CREATE OR REPLACE FUNCTION lym_assert_asset_transaction_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entry_count bigint;
BEGIN
  SELECT count(*) INTO entry_count FROM asset_ledger_entries WHERE transaction_id=NEW.id;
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
    HAVING (SELECT COALESCE(sum(all_entries.amount_minor),0)
            FROM asset_ledger_entries all_entries
            WHERE all_entries.account_id=a.id) < 0
  ) THEN
    RAISE EXCEPTION 'LYM_INSUFFICIENT_ASSET_BALANCE' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS asset_transaction_balance_check ON asset_transactions;
CREATE CONSTRAINT TRIGGER asset_transaction_balance_check AFTER INSERT ON asset_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION lym_assert_asset_transaction_balanced();

CREATE OR REPLACE FUNCTION lym_create_user_asset_control() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO user_asset_controls(user_id) VALUES(NEW.id) ON CONFLICT(user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS user_asset_control_on_user_create ON "user";
CREATE TRIGGER user_asset_control_on_user_create AFTER INSERT ON "user" FOR EACH ROW EXECUTE FUNCTION lym_create_user_asset_control();

CREATE OR REPLACE FUNCTION lym_create_member_asset_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO user_asset_controls(user_id) VALUES(NEW.id) ON CONFLICT(user_id) DO NOTHING;
  INSERT INTO asset_accounts(account_kind,owner_user_id,asset_code)
    VALUES('user',NEW.id,'USD') ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS member_asset_account_on_profile_create ON member_profiles;
CREATE TRIGGER member_asset_account_on_profile_create AFTER INSERT ON member_profiles FOR EACH ROW EXECUTE FUNCTION lym_create_member_asset_account();

INSERT INTO user_asset_controls(user_id) SELECT id FROM "user" ON CONFLICT(user_id) DO NOTHING;
INSERT INTO asset_accounts(account_kind,owner_user_id,asset_code)
 SELECT 'user',id,'USD' FROM member_profiles ON CONFLICT DO NOTHING;

CREATE OR REPLACE VIEW user_asset_balances AS
 SELECT a.owner_user_id AS user_id,a.asset_code,d.asset_scale,
        COALESCE(sum(e.amount_minor),0)::bigint AS balance_minor,
        count(e.id)::bigint AS ledger_entry_count
 FROM asset_accounts a
 JOIN asset_definitions d ON d.asset_code=a.asset_code
 LEFT JOIN asset_ledger_entries e ON e.account_id=a.id
 WHERE a.account_kind='user'
 GROUP BY a.owner_user_id,a.asset_code;
),
  asset_scale smallint NOT NULL CHECK (asset_scale BETWEEN 0 AND 18),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO asset_definitions(asset_code,asset_scale,status) VALUES('USD',2,'active')
ON CONFLICT(asset_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS asset_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_kind text NOT NULL CHECK (account_kind IN ('user','system')),
  owner_user_id text REFERENCES "user"(id) ON DELETE RESTRICT,
  system_code text,
  asset_code char(3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((account_kind='user' AND owner_user_id IS NOT NULL AND system_code IS NULL)
      OR (account_kind='system' AND owner_user_id IS NULL AND system_code IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS asset_accounts_user_asset_uq ON asset_accounts(owner_user_id,asset_code) WHERE account_kind='user';
CREATE UNIQUE INDEX IF NOT EXISTS asset_accounts_system_asset_uq ON asset_accounts(system_code,asset_code) WHERE account_kind='system';

CREATE TABLE IF NOT EXISTS asset_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key varchar(160) NOT NULL UNIQUE,
  transaction_type text NOT NULL CHECK (transaction_type IN ('deposit','withdrawal','transfer','adjustment','fee','reversal')),
  external_reference varchar(255),
  created_by text REFERENCES "user"(id) ON DELETE RESTRICT,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS asset_ledger_entries (
  id bigserial PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES asset_transactions(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES asset_accounts(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asset_ledger_account_created_idx ON asset_ledger_entries(account_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS asset_ledger_transaction_idx ON asset_ledger_entries(transaction_id);

CREATE OR REPLACE FUNCTION lym_reject_frozen_asset_posting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id text; account_kind_value text; frozen boolean;
BEGIN
  SELECT owner_user_id,account_kind INTO owner_id,account_kind_value
  FROM asset_accounts WHERE id=NEW.account_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LYM_ASSET_ACCOUNT_NOT_FOUND' USING ERRCODE='23503';
  END IF;
  IF account_kind_value='user' THEN
    SELECT is_frozen INTO frozen FROM user_asset_controls WHERE user_id=owner_id;
    IF COALESCE(frozen,false) THEN
      RAISE EXCEPTION 'LYM_ASSETS_FROZEN' USING ERRCODE='55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS asset_ledger_frozen_guard ON asset_ledger_entries;
CREATE TRIGGER asset_ledger_frozen_guard BEFORE INSERT ON asset_ledger_entries FOR EACH ROW EXECUTE FUNCTION lym_reject_frozen_asset_posting();

CREATE OR REPLACE FUNCTION lym_reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'LYM_LEDGER_IS_APPEND_ONLY' USING ERRCODE='55000';
END;
$$;
DROP TRIGGER IF EXISTS asset_ledger_immutable ON asset_ledger_entries;
CREATE TRIGGER asset_ledger_immutable BEFORE UPDATE OR DELETE ON asset_ledger_entries FOR EACH ROW EXECUTE FUNCTION lym_reject_ledger_mutation();
DROP TRIGGER IF EXISTS asset_transactions_immutable ON asset_transactions;
CREATE TRIGGER asset_transactions_immutable BEFORE UPDATE OR DELETE ON asset_transactions FOR EACH ROW EXECUTE FUNCTION lym_reject_ledger_mutation();

CREATE OR REPLACE FUNCTION lym_assert_asset_transaction_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entry_count bigint;
BEGIN
  SELECT count(*) INTO entry_count FROM asset_ledger_entries WHERE transaction_id=NEW.id;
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
    HAVING (SELECT COALESCE(sum(all_entries.amount_minor),0)
            FROM asset_ledger_entries all_entries
            WHERE all_entries.account_id=a.id) < 0
  ) THEN
    RAISE EXCEPTION 'LYM_INSUFFICIENT_ASSET_BALANCE' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS asset_transaction_balance_check ON asset_transactions;
CREATE CONSTRAINT TRIGGER asset_transaction_balance_check AFTER INSERT ON asset_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION lym_assert_asset_transaction_balanced();

CREATE OR REPLACE FUNCTION lym_create_user_asset_control() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO user_asset_controls(user_id) VALUES(NEW.id) ON CONFLICT(user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS user_asset_control_on_user_create ON "user";
CREATE TRIGGER user_asset_control_on_user_create AFTER INSERT ON "user" FOR EACH ROW EXECUTE FUNCTION lym_create_user_asset_control();

CREATE OR REPLACE FUNCTION lym_create_member_asset_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO user_asset_controls(user_id) VALUES(NEW.id) ON CONFLICT(user_id) DO NOTHING;
  INSERT INTO asset_accounts(account_kind,owner_user_id,asset_code)
    VALUES('user',NEW.id,'USD') ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS member_asset_account_on_profile_create ON member_profiles;
CREATE TRIGGER member_asset_account_on_profile_create AFTER INSERT ON member_profiles FOR EACH ROW EXECUTE FUNCTION lym_create_member_asset_account();

INSERT INTO user_asset_controls(user_id) SELECT id FROM "user" ON CONFLICT(user_id) DO NOTHING;
INSERT INTO asset_accounts(account_kind,owner_user_id,asset_code)
 SELECT 'user',id,'USD' FROM member_profiles ON CONFLICT DO NOTHING;

CREATE OR REPLACE VIEW user_asset_balances AS
 SELECT a.owner_user_id AS user_id,a.asset_code,
        COALESCE(sum(e.amount_minor),0)::bigint AS balance_minor,
        count(e.id)::bigint AS ledger_entry_count
 FROM asset_accounts a
 LEFT JOIN asset_ledger_entries e ON e.account_id=a.id
 WHERE a.account_kind='user'
 GROUP BY a.owner_user_id,a.asset_code;
