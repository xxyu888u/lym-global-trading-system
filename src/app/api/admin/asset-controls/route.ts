import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasSuperAdminAccess } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function GET() {
  if (!(await hasSuperAdminAccess())) {
    return NextResponse.json({ error: "仅唯一创始人可以查看平台资产控制台" }, { status: 403 });
  }
  const protectedIds = [
    ...(process.env.SUPER_ADMIN_USER_IDS || "").split(","),
    ...(process.env.ADMIN_USER_IDS || "").split(","),
  ].map((value) => value.trim()).filter(Boolean);
  try {
    const result = await getPool().query(
      `SELECT mp.id,mp.email,mp.display_name,
              COALESCE(c.is_frozen,false) AS asset_frozen,
              c.freeze_reason,c.frozen_at,
              COALESCE(b.assets,'[]'::jsonb) AS assets
       FROM member_profiles mp
       JOIN "user" u ON u.id=mp.id
       LEFT JOIN user_asset_controls c ON c.user_id=mp.id
       LEFT JOIN LATERAL (
         SELECT jsonb_agg(jsonb_build_object(
           'assetCode',v.asset_code,
           'assetScale',v.asset_scale,
           'balanceMinor',v.balance_minor::text,
           'ledgerEntryCount',v.ledger_entry_count
         ) ORDER BY v.asset_code) AS assets
         FROM user_asset_balances v WHERE v.user_id=mp.id
       ) b ON TRUE
       WHERE mp.role='member' AND u.role='member'
         AND NOT (mp.id = ANY($1::text[]))
       ORDER BY mp.created_at DESC
       LIMIT 500`,
      [protectedIds]
    );
    return NextResponse.json({ members: result.rows, note: "余额仅来自已入账的双重记账流水；初始化账户余额为零，不代表 LYM 已接收或托管资金。" });
  } catch {
    return NextResponse.json({ error: "资产控制数据暂时不可用。" }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) {
    return NextResponse.json({ error: "仅唯一创始人可以冻结或解冻平台资产" }, { status: 403 });
  }
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.userId !== "string" ||
    body.userId.length < 1 ||
    body.userId.length > 128 ||
    !["freeze", "unfreeze"].includes(body.action) ||
    body.confirm !== (body.action === "freeze" ? "FREEZE_ASSETS" : "UNFREEZE_ASSETS") ||
    typeof body.reason !== "string" ||
    body.reason.trim().length < 10 ||
    body.reason.length > 1000
  ) {
    return NextResponse.json({ error: "目标用户、操作确认及至少10字的原因均为必填。" }, { status: 400 });
  }

  const targetId = body.userId.trim();
  const protectedIds = [
    ...(process.env.SUPER_ADMIN_USER_IDS || "").split(","),
    ...(process.env.ADMIN_USER_IDS || "").split(","),
  ].map((value) => value.trim()).filter(Boolean);
  if (targetId === session.user.id || protectedIds.includes(targetId)) {
    return NextResponse.json({ error: "创始人、管理员及系统账号受保护。" }, { status: 403 });
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const target = await client.query(
      `SELECT mp.id,mp.role,u.role AS auth_role
       FROM member_profiles mp
       JOIN "user" u ON u.id=mp.id
       WHERE mp.id=$1
       FOR UPDATE OF mp,u`,
      [targetId]
    );
    if (!target.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "目标用户不存在。" }, { status: 404 });
    }
    if (target.rows[0].role !== "member" || target.rows[0].auth_role !== "member" || protectedIds.includes(targetId)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "仅普通用户的平台资产可通过此入口控制；管理员和系统账号受保护。" }, { status: 403 });
    }

    await client.query(
      "INSERT INTO user_asset_controls(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",
      [targetId]
    );
    const current = await client.query(
      "SELECT is_frozen FROM user_asset_controls WHERE user_id=$1 FOR UPDATE",
      [targetId]
    );
    const wasFrozen = Boolean(current.rows[0]?.is_frozen);
    if (body.action === "freeze" && wasFrozen) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "该用户的平台资产已经冻结。" }, { status: 409 });
    }
    if (body.action === "unfreeze" && !wasFrozen) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "该用户的平台资产当前并未冻结。" }, { status: 409 });
    }

    if (body.action === "freeze") {
      await client.query(
        `UPDATE user_asset_controls
         SET is_frozen=true,freeze_reason=$2,frozen_by=$3,frozen_at=NOW(),
             updated_at=NOW(),version=version+1
         WHERE user_id=$1`,
        [targetId, body.reason.trim(), session.user.id]
      );
    } else {
      await client.query(
        `UPDATE user_asset_controls
         SET is_frozen=false,freeze_reason=NULL,frozen_by=NULL,frozen_at=NULL,
             updated_at=NOW(),version=version+1
         WHERE user_id=$1`,
        [targetId]
      );
    }

    await client.query(
      `INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata)
       VALUES($1,$2,$3,$4)`,
      [
        session.user.id,
        body.action === "freeze" ? "founder.assets_frozen" : "founder.assets_unfrozen",
        targetId,
        JSON.stringify({
          reason: body.reason.trim(),
          previous_frozen: wasFrozen,
          new_frozen: body.action === "freeze",
          account_status_changed: false,
          ledger_changed: false,
          balances_confiscated: false,
          transfer_withdrawal_blocked_at_ledger: true
        })
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({
      ok: true,
      userId: targetId,
      assetFrozen: body.action === "freeze",
      accountStatusChanged: false,
      balancesChanged: false,
      message: body.action === "freeze"
        ? "平台资产操作已冻结；余额和账本保持不变。"
        : "平台资产操作限制已解除；余额和账本保持不变。"
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "55000" || code === "23514") {
      return NextResponse.json({ error: "数据库资产安全约束拒绝了该操作。" }, { status: 409 });
    }
    return NextResponse.json({ error: "资产控制服务暂时不可用，状态未确认变更。" }, { status: 503 });
  } finally {
    client.release();
  }
}
