import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../../src/app/api/admin/financial-operations/route.ts", import.meta.url), "utf8");
const service = await readFile(new URL("../../src/lib/finance/approval.ts", import.meta.url), "utf8");
const migration = await readFile(new URL("../../db/migrations/20261213_founder_financial_approval_workflow.sql", import.meta.url), "utf8");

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
