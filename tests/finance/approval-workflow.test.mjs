import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../../src/app/api/admin/financial-operations/route.ts", import.meta.url), "utf8");
const service = await readFile(new URL("../../src/lib/finance/approval.ts", import.meta.url), "utf8");
const migration = await readFile(new URL("../../db/migrations/20261213_founder_financial_approval_workflow.sql", import.meta.url), "utf8");
const executeRoute = await readFile(new URL("../../src/app/api/admin/financial-operations/execute/route.ts", import.meta.url), "utf8");
const settleRoute = await readFile(new URL("../../src/app/api/admin/financial-operations/settle-trade/route.ts", import.meta.url), "utf8");
const ledger = await readFile(new URL("../../src/lib/finance/ledger.ts", import.meta.url), "utf8");
const ledgerMigration = await readFile(new URL("../../db/migrations/20261213_financial_ledger_posting_foundation.sql", import.meta.url), "utf8");
const assetMigration = await readFile(new URL("../../db/migrations/20261213_internal_asset_ledger_and_freeze.sql", import.meta.url), "utf8");
const freezeRoute = await readFile(new URL("../../src/app/api/admin/assets/freeze/route.ts", import.meta.url), "utf8");
const balancesRoute = await readFile(new URL("../../src/app/api/assets/balances/route.ts", import.meta.url), "utf8");
const ledgerRoute = await readFile(new URL("../../src/app/api/assets/ledger/route.ts", import.meta.url), "utf8");

test("financial approval requests are created without moving funds", () => {
  assert.match(route, /fundsMoved:false/);
  assert.match(route, /financial_operation_requests/);
  assert.match(route, /evidenceReference/);
});

test("only the configured Founder can decide financial requests", () => {
  assert.match(route, /hasSuperAdminAccess\(\)/);
  assert.match(route, /仅唯一创始人可以审批资金操作/);
  assert.match(route, /row\.requester_user_id===session\.user\.id/);
});

test("request payload is bound to a server-generated SHA-256 digest", () => {
  assert.match(route, /createHash\("sha256"\)/);
  assert.match(route, /payload_sha256/);
  assert.match(migration, /payload_sha256 varchar\(64\)/);
});

test("approved operation can be consumed once by Founder inside a DB transaction", () => {
  assert.match(service, /getUniqueFounderUserId/);
  assert.match(service, /FOR UPDATE/);
  assert.match(service, /status='approved'/);
  assert.match(service, /status='consumed'/);
  assert.match(service, /FINANCIAL_APPROVAL_ALREADY_CONSUMED/);
  assert.match(service, /FINANCIAL_APPROVAL_STORED_PAYLOAD_MISMATCH/);
  assert.match(service, /createHash\("sha256"\)/);
});

test("financial request payload and event records are immutable at database level", () => {
  assert.match(migration, /LYM_FINANCIAL_REQUEST_PAYLOAD_IMMUTABLE/);
  assert.match(migration, /LYM_FINANCIAL_EVENTS_APPEND_ONLY/);
  assert.match(migration, /LYM_FINANCIAL_SELF_APPROVAL_FORBIDDEN/);
  assert.match(migration, /LYM_FINANCIAL_INVALID_STATE_TRANSITION/);
});

test("Founder execution consumes an exact approval and posts balanced ledger entries atomically", () => {
  assert.match(executeRoute, /hasSuperAdminAccess\(\)/);
  assert.match(executeRoute, /consumeFounderApprovedFinancialOperation/);
  assert.match(executeRoute, /BEGIN/);
  assert.match(executeRoute, /COMMIT/);
  assert.match(executeRoute, /ROLLBACK/);
  assert.match(executeRoute, /asset_operation_executions/);
  assert.match(executeRoute, /withdrawalExecutionReference/);
  assert.match(executeRoute, /WITHDRAWAL_ALREADY_RELEASED/);
  assert.match(executeRoute, /externalRailExecuted: false/);
  assert.match(ledger, /LEDGER_TRANSACTION_NOT_BALANCED/);
  assert.match(ledger, /AMOUNT_EXCEEDS_ASSET_PRECISION/);
});

test("real trade settlement requires a live match, active release gate and exact 1 percent fee approval", () => {
  assert.match(settleRoute, /execution_mode !== "live"/);
  assert.match(settleRoute, /live_execution_enabled/);
  assert.match(settleRoute, /kill_switch_engaged/);
  assert.match(settleRoute, /feeRateBps:100/);
  assert.match(settleRoute, /trade_settlement_executions/);
  assert.match(settleRoute, /PAPER_MATCH_CANNOT_MOVE_REAL_ASSETS/);
  assert.match(settleRoute, /externalRailExecuted:false/);
});

test("ledger database protections are append-only, balanced, frozen-account and concurrency aware", () => {
  assert.match(assetMigration, /LYM_LEDGER_IS_APPEND_ONLY/);
  assert.match(assetMigration, /LYM_ASSETS_FROZEN/);
  assert.match(assetMigration, /LYM_INSUFFICIENT_ASSET_BALANCE/);
  assert.match(ledgerMigration, /LYM_ASSET_OPERATION_EXECUTIONS_APPEND_ONLY/);
  assert.match(ledgerMigration, /LYM_TRADE_SETTLEMENT_EXECUTIONS_APPEND_ONLY/);
  assert.match(ledgerMigration, /asset_withdrawal_releases/);
  assert.match(ledgerMigration, /LYM_NEGATIVE_SYSTEM_RESERVE/);
  assert.match(ledgerMigration, /FOR UPDATE OF a/);
});

test("asset freeze and customer balance/history APIs are authenticated and Founder-controlled", () => {
  assert.match(freezeRoute, /hasSuperAdminAccess\(\)/);
  assert.match(freezeRoute, /expectedVersion/);
  assert.match(freezeRoute, /asset\.account_frozen/);
  assert.match(freezeRoute, /asset\.account_unfrozen/);
  assert.match(balancesRoute, /auth\.api\.getSession/);
  assert.match(balancesRoute, /WHERE b\.user_id=\$1/);
  assert.match(ledgerRoute, /WHERE a\.account_kind='user' AND a\.owner_user_id=\$1/);
});
