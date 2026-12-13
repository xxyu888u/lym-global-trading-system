import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasSuperAdminAccess } from "@/lib/admin-auth";
import { consumeFounderApprovedFinancialOperation } from "@/lib/finance/approval";
import { getAssetScale, getSystemAssetAccount, getUserAssetAccount, postBalancedAssetTransaction, toMinorUnits } from "@/lib/finance/ledger";

export const runtime = "nodejs";

const schema = z.object({
  requestId: z.string().uuid(),
  expectedPayloadSha256: z.string().regex(/^[0-9a-f]{64}$/),
  executionReference: z.string().regex(/^[A-Za-z0-9:_-]{8,160}$/),
}).strict();

export async function POST(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) {
    return NextResponse.json({ error: "仅唯一创始人可以执行已批准的资金账本操作。" }, { status: 403 });
  }
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "请先登录。" }, { status: 401 });

  const raw = await request.text();
  if (raw.length > 4096) return NextResponse.json({ error: "请求体过大。" }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "请求格式无效。" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "执行参数无效。", details: parsed.error.flatten() }, { status: 400 });

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      `SELECT e.id,e.execution_reference,e.payload_sha256,e.asset_transaction_id,t.metadata
         FROM asset_operation_executions e
         JOIN asset_transactions t ON t.id=e.asset_transaction_id
        WHERE e.approval_request_id=$1
        FOR UPDATE OF e`,
      [parsed.data.requestId]
    );
    if (existing.rowCount) {
      const row = existing.rows[0];
      if (row.payload_sha256 !== parsed.data.expectedPayloadSha256 ||
          row.execution_reference !== parsed.data.executionReference) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "该审批已使用，执行参数不匹配。" }, { status: 409 });
      }
      await client.query("COMMIT");
      return NextResponse.json({
        ok: true, duplicate: true, executionReference: row.execution_reference,
        assetTransactionId: row.asset_transaction_id, fundsExternallyMoved: false,
        note: "账本操作此前已成功记录；外部银行或托管机构转账未由本 API 执行。",
      });
    }

    const approved = await consumeFounderApprovedFinancialOperation(client, {
      requestId: parsed.data.requestId,
      executionReference: parsed.data.executionReference,
      expectedPayloadSha256: parsed.data.expectedPayloadSha256,
      actingFounderUserId: session.user.id,
    });
    if (approved.operation_type === "settlement") throw new Error("USE_TRADE_SETTLEMENT_ENDPOINT");
    const payload = approved.operation_payload as Record<string, unknown>;
    const purpose = typeof payload.purpose === "string" ? payload.purpose : "";
    if (purpose.length < 3) throw new Error("FINANCIAL_OPERATION_PURPOSE_MISSING");

    const subject = await client.query(
      `SELECT u.id FROM "user" u JOIN member_profiles mp ON mp.id=u.id
        WHERE u.id=$1 AND u.role='member' AND mp.role='member'
          AND u.status='active' AND mp.status='active' FOR UPDATE OF u,mp`,
      [approved.subject_user_id]
    );
    if (!subject.rowCount) throw new Error("FINANCIAL_SUBJECT_NOT_ELIGIBLE");
    const scale = await getAssetScale(client, approved.asset_code);
    const amountMinor = toMinorUnits(approved.amount, scale);
    const entries: Array<{ accountId: string; amountMinor: bigint }> = [];
    let withdrawalApprovalRequestId: string | null = null;
    let withdrawalExecutionReference: string | null = null;
    let transactionType: "deposit" | "withdrawal" | "transfer" | "adjustment" | "fee" | "reversal" = "adjustment";

    if (approved.operation_type === "deposit_credit") {
      const userAccount = await getUserAssetAccount(client, approved.subject_user_id, approved.asset_code);
      const clearing = await getSystemAssetAccount(client, "DEPOSIT_CLEARING", approved.asset_code);
      entries.push({ accountId: userAccount, amountMinor });
      entries.push({ accountId: clearing, amountMinor: -amountMinor });
      transactionType = "deposit";
    } else if (approved.operation_type === "withdrawal") {
      const userAccount = await getUserAssetAccount(client, approved.subject_user_id, approved.asset_code);
      const payable = await getSystemAssetAccount(client, "WITHDRAWAL_PAYABLE", approved.asset_code);
      entries.push({ accountId: userAccount, amountMinor: -amountMinor });
      entries.push({ accountId: payable, amountMinor });
      transactionType = "withdrawal";
    } else if (approved.operation_type === "internal_transfer") {
      const targetUserId = typeof payload.targetUserId === "string" ? payload.targetUserId : "";
      if (!targetUserId || targetUserId === approved.subject_user_id) throw new Error("TRANSFER_TARGET_INVALID");
      const target = await client.query(
        `SELECT u.id FROM "user" u JOIN member_profiles mp ON mp.id=u.id
          WHERE u.id=$1 AND u.role='member' AND mp.role='member'
            AND u.status='active' AND mp.status='active' FOR UPDATE OF u,mp`,
        [targetUserId]
      );
      if (!target.rowCount) throw new Error("TRANSFER_TARGET_NOT_ELIGIBLE");
      const orderedUsers=[approved.subject_user_id,targetUserId].sort();
      const accountByUser=new Map<string,string>();
      for(const userId of orderedUsers) accountByUser.set(userId,await getUserAssetAccount(client,userId,approved.asset_code));
      const sourceAccount=accountByUser.get(approved.subject_user_id)!;
      const targetAccount=accountByUser.get(targetUserId)!;
      entries.push({ accountId: sourceAccount, amountMinor: -amountMinor });
      entries.push({ accountId: targetAccount, amountMinor });
      transactionType = "transfer";
    } else if (approved.operation_type === "fee_adjustment") {
      const userAccount = await getUserAssetAccount(client, approved.subject_user_id, approved.asset_code);
      const revenue = await getSystemAssetAccount(client, "FEE_REVENUE", approved.asset_code);
      entries.push({ accountId: userAccount, amountMinor: -amountMinor });
      entries.push({ accountId: revenue, amountMinor });
      transactionType = "fee";
    } else if (approved.operation_type === "refund") {
      const userAccount = await getUserAssetAccount(client, approved.subject_user_id, approved.asset_code);
      const clearing = await getSystemAssetAccount(client, "REFUND_CLEARING", approved.asset_code);
      entries.push({ accountId: userAccount, amountMinor });
      entries.push({ accountId: clearing, amountMinor: -amountMinor });
      transactionType = "reversal";
    } else if (approved.operation_type === "custody_release") {
      withdrawalExecutionReference = typeof payload.withdrawalExecutionReference === "string" ? payload.withdrawalExecutionReference : null;
      if (!withdrawalExecutionReference) throw new Error("WITHDRAWAL_REFERENCE_REQUIRED");
      const withdrawal = await client.query(
        `SELECT e.approval_request_id,r.subject_user_id,r.asset_code,r.amount::text
           FROM asset_operation_executions e
           JOIN financial_operation_requests r ON r.id=e.approval_request_id
          WHERE e.execution_reference=$1 AND e.operation_type='withdrawal' AND r.status='consumed'
          FOR UPDATE OF e,r`,
        [withdrawalExecutionReference]
      );
      if (!withdrawal.rowCount) throw new Error("WITHDRAWAL_EXECUTION_NOT_FOUND");
      const priorWithdrawal = withdrawal.rows[0];
      if (priorWithdrawal.subject_user_id !== approved.subject_user_id ||
          priorWithdrawal.asset_code !== approved.asset_code ||
          priorWithdrawal.amount !== approved.amount) throw new Error("WITHDRAWAL_RELEASE_SCOPE_MISMATCH");
      const alreadyReleased = await client.query(
        "SELECT id FROM asset_withdrawal_releases WHERE withdrawal_approval_request_id=$1 FOR UPDATE",
        [priorWithdrawal.approval_request_id]
      );
      if (alreadyReleased.rowCount) throw new Error("WITHDRAWAL_ALREADY_RELEASED");
      withdrawalApprovalRequestId = priorWithdrawal.approval_request_id;
      const payable = await getSystemAssetAccount(client, "WITHDRAWAL_PAYABLE", approved.asset_code);
      const custody = await getSystemAssetAccount(client, "CUSTODY_SETTLEMENT", approved.asset_code);
      entries.push({ accountId: payable, amountMinor: -amountMinor });
      entries.push({ accountId: custody, amountMinor });
      transactionType = "adjustment";
    } else {
      throw new Error("FINANCIAL_OPERATION_TYPE_NOT_SUPPORTED");
    }

    const transactionId = await postBalancedAssetTransaction(client, {
      idempotencyKey: "financial-approval:" + approved.id,
      transactionType,
      externalReference: parsed.data.executionReference,
      createdBy: session.user.id,
      metadata: {
        approvalRequestId: approved.id,
        operationType: approved.operation_type,
        payloadSha256: approved.payload_sha256,
        evidenceReference: approved.evidence_reference,
        purpose,
        externalRailExecuted: false,
      },
      entries,
    });

    await client.query(
      `INSERT INTO asset_operation_executions
        (approval_request_id,asset_transaction_id,operation_type,payload_sha256,executed_by,execution_reference)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [approved.id,transactionId,approved.operation_type,approved.payload_sha256,session.user.id,parsed.data.executionReference]
    );
    if (withdrawalApprovalRequestId && withdrawalExecutionReference) {
      await client.query(
        `INSERT INTO asset_withdrawal_releases
          (withdrawal_approval_request_id,release_approval_request_id,asset_transaction_id,
           withdrawal_execution_reference,release_execution_reference,amount_minor,asset_code,
           released_by,evidence_reference)
         VALUES($1,$2,$3,$4,$5,$6::bigint,$7,$8,$9)`,
        [withdrawalApprovalRequestId,approved.id,transactionId,withdrawalExecutionReference,
         parsed.data.executionReference,amountMinor.toString(),approved.asset_code,session.user.id,approved.evidence_reference]
      );
    }

    await client.query(
      `INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata)
       VALUES($1,'financial.ledger_posted',$2,$3::jsonb)`,
      [session.user.id,approved.subject_user_id,JSON.stringify({
        approvalRequestId: approved.id, assetTransactionId: transactionId,
        operationType: approved.operation_type, assetCode: approved.asset_code,
        amount: approved.amount, payloadSha256: approved.payload_sha256,
        executionReference: parsed.data.executionReference, externalRailExecuted: false,
      })]
    );

    await client.query("COMMIT");
    return NextResponse.json({
      ok: true, duplicate: false, approvalRequestId: approved.id,
      assetTransactionId: transactionId, executionReference: parsed.data.executionReference,
      operationType: approved.operation_type, assetCode: approved.asset_code,
      amount: approved.amount, ledgerPosted: true, externalRailExecuted: false,
      note: "已在同一数据库事务中消费创始人审批并写入平衡账本；银行、链上或托管机构的外部划款未由本 API 执行。",
    }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = error instanceof Error ? error.message : "FINANCIAL_EXECUTION_FAILED";
    const messages: Record<string,string> = {
      FINANCIAL_APPROVAL_NOT_FOUND: "资金审批不存在。",
      FINANCIAL_APPROVAL_NOT_APPROVED: "资金审批尚未批准或已被消费。",
      FINANCIAL_APPROVAL_EXPIRED: "资金审批已过期。",
      FINANCIAL_APPROVAL_PAYLOAD_MISMATCH: "资金审批内容摘要不匹配。",
      FINANCIAL_APPROVAL_STORED_PAYLOAD_MISMATCH: "审批存储内容校验失败。",
      FINANCIAL_APPROVER_NOT_FOUNDER: "审批人不是唯一创始人。",
      FOUNDER_ONLY_FINANCIAL_EXECUTION: "仅唯一创始人可以执行资金账本操作。",
      ASSETS_FROZEN: "该账号资产已冻结。",
      INSUFFICIENT_ASSET_BALANCE: "可用余额不足。",
      ASSET_NOT_ACTIVE: "资产未启用或不存在。",
      ASSET_CONTROL_MISSING: "资产安全控制记录缺失。",
      SYSTEM_ASSET_ACCOUNT_NOT_CONFIGURED: "系统账本账户未配置。",
      AMOUNT_EXCEEDS_ASSET_PRECISION: "金额超过该资产精度。",
      AMOUNT_OUT_OF_LEDGER_RANGE: "金额超过账本安全范围。",
      TRANSFER_TARGET_INVALID: "内部转账目标无效。",
      TRANSFER_TARGET_NOT_ELIGIBLE: "转账目标账号未通过资格检查。",
      USE_TRADE_SETTLEMENT_ENDPOINT: "成交结算必须使用专用结算审批流程。",
    };
    const status = code.includes("NOT_FOUND") ? 404
      : code.includes("NOT_APPROVED") || code.includes("EXPIRED") ? 409
      : code.includes("FOUNDER") || code.includes("APPROVER") ? 403
      : code.includes("BALANCE") || code.includes("FROZEN") ? 409
      : 503;
    return NextResponse.json({ error: messages[code] || "资金账本操作失败，事务已回滚。", code }, { status });
  } finally {
    client.release();
  }
}
