import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../../db/migrations/20261213_trade_audit_and_matching_guards.sql", import.meta.url), "utf8");
const orderSchema = await readFile(new URL("../../db/migrations/20261213_secure_order_management_core.sql", import.meta.url), "utf8");
const riskRoute = await readFile(new URL("../../src/app/api/admin/risk-cases/route.ts", import.meta.url), "utf8");
const paperApi = await readFile(new URL("../../src/app/api/trading/orders/route.ts", import.meta.url), "utf8");
const paperService = await readFile(new URL("../../src/lib/trading/paper-execution.ts", import.meta.url), "utf8");

test("trade order and fill schema remains paper-only", () => {
  assert.match(orderSchema, /CHECK\s*\(execution_mode\s*=\s*'paper'\)/i);
  assert.match(orderSchema, /CHECK\s*\(live_execution_enabled\s*=\s*false\)/i);
  assert.match(orderSchema, /CHECK\s*\(kill_switch_engaged\s*=\s*true\)/i);
});

test("database migration protects event, fill, risk and match rows from mutation", () => {
  assert.match(migration, /trade_order_events_immutable[\s\S]*?BEFORE UPDATE OR DELETE/i);
  assert.match(migration, /trade_fills_immutable[\s\S]*?BEFORE UPDATE OR DELETE/i);
  assert.match(migration, /trade_risk_decisions_immutable[\s\S]*?BEFORE UPDATE OR DELETE/i);
  assert.match(migration, /trade_matches_immutable[\s\S]*?BEFORE UPDATE OR DELETE/i);
});

test("database matching guard enforces two-party, non-self, risk-approved paper matches", () => {
  assert.match(migration, /LYM_SELF_TRADE_PREVENTED/);
  assert.match(migration, /LYM_MATCH_RISK_APPROVAL_MISSING/);
  assert.match(migration, /maker\.execution_mode <> 'paper' OR taker\.execution_mode <> 'paper'/);
  assert.match(migration, /LYM_MATCH_EXCEEDS_REMAINING_ORDER/);
  assert.match(migration, /LYM_ORDER_MUST_START_BEFORE_RISK_APPROVAL/);
  assert.match(migration, /LYM_RISK_DECISION_REQUIRES_PENDING_ORDER/);
  assert.match(migration, /trade_risk_decisions_order_once_idx/);
  assert.match(migration, /fee_payer_policy IN \('buyer','seller','split','unassigned'\)/);
});

test("risk case reads exclude ordinary admins", () => {
  assert.match(riskRoute, /if \(!\(await hasSuperAdminAccess\(\)\) && !\(await hasAIManagerAccess\(\)\)\)/);
  assert.doesNotMatch(riskRoute, /hasAdminAccess/);
});

test("public trading API is authenticated and paper-only", () => {
  assert.match(paperApi, /auth\.api\.getSession/);
  assert.match(paperApi, /submitPaperLimitOrder/);
  assert.match(paperApi, /export async function GET/);
  assert.match(paperApi, /export async function DELETE/);
  assert.match(paperApi, /模拟撮合/);
  assert.match(paperService, /execution_mode/);
  assert.match(paperService, /'paper'/);
  assert.match(paperService, /'unassigned','paper'/);
  assert.match(paperService, /pg_advisory_xact_lock/);
});
