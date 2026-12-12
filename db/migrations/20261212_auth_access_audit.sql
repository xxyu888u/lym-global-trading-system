-- LYM Global authentication audit trail.
-- Records successful registration, successful session creation (login), and logout.
-- Never stores passwords, password hashes, session tokens, OTPs, or secrets.

CREATE TABLE IF NOT EXISTS auth_access_events (
  id BIGSERIAL PRIMARY KEY,
  event_type VARCHAR(40) NOT NULL CHECK (event_type IN ('register_success','login_success','logout')),
  auth_user_id TEXT NOT NULL,
  username TEXT,
  email TEXT,
  ip_address TEXT,
  user_agent TEXT,
  session_id TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS auth_access_events_user_time_idx
  ON auth_access_events(auth_user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS auth_access_events_type_time_idx
  ON auth_access_events(event_type, occurred_at DESC);

CREATE OR REPLACE FUNCTION lym_log_user_registration() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auth_access_events(event_type, auth_user_id, username, email, occurred_at)
  VALUES ('register_success', NEW.id, COALESCE(NEW.username, NEW."displayUsername", NEW.name), NEW.email, COALESCE(NEW."createdAt", NOW()));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lym_user_registration_audit ON "user";
CREATE TRIGGER lym_user_registration_audit
AFTER INSERT ON "user"
FOR EACH ROW EXECUTE FUNCTION lym_log_user_registration();

CREATE OR REPLACE FUNCTION lym_log_session_access() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE u RECORD;
BEGIN
  SELECT id, username, "displayUsername", name, email
    INTO u FROM "user" WHERE id = NEW."userId";
  INSERT INTO auth_access_events(event_type, auth_user_id, username, email, ip_address, user_agent, session_id, occurred_at)
  VALUES ('login_success', NEW."userId", COALESCE(u.username, u."displayUsername", u.name), u.email, NEW."ipAddress", NEW."userAgent", NEW.id, COALESCE(NEW."createdAt", NOW()));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lym_session_login_audit ON session;
CREATE TRIGGER lym_session_login_audit
AFTER INSERT ON session
FOR EACH ROW EXECUTE FUNCTION lym_log_session_access();

CREATE OR REPLACE FUNCTION lym_log_session_logout() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE u RECORD;
BEGIN
  SELECT id, username, "displayUsername", name, email
    INTO u FROM "user" WHERE id = OLD."userId";
  INSERT INTO auth_access_events(event_type, auth_user_id, username, email, ip_address, user_agent, session_id, occurred_at)
  VALUES ('logout', OLD."userId", COALESCE(u.username, u."displayUsername", u.name), u.email, OLD."ipAddress", OLD."userAgent", OLD.id, NOW());
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS lym_session_logout_audit ON session;
CREATE TRIGGER lym_session_logout_audit
AFTER DELETE ON session
FOR EACH ROW EXECUTE FUNCTION lym_log_session_logout();
