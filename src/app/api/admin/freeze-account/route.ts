import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasSuperAdminAccess } from "@/lib/admin-auth";

export const runtime = "nodejs";

/** Founder-only direct account suspension. This does not freeze assets held by external services. */
export async function POST(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) {
    return NextResponse.json({ error: "仅唯一创始人可以直接冻结账号" }, { status: 403 });
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.id !== "string" ||
    body.id.length < 1 ||
    body.id.length > 128 ||
    body.confirm !== "FREEZE" ||
    typeof body.reason !== "string" ||
    body.reason.trim().length < 10 ||
    body.reason.length > 1000
  ) {
    return NextResponse.json({ error: "目标账号、冻结确认及至少10字的冻结原因均为必填。" }, { status: 400 });
  }

  const targetId = body.id.trim();
  const protectedIds = [
    ...(process.env.SUPER_ADMIN_USER_IDS || "").split(","),
    ...(process.env.ADMIN_USER_IDS || "").split(","),
  ].map((value) => value.trim()).filter(Boolean);
  if (targetId === session.user.id || protectedIds.includes(targetId)) {
    return NextResponse.json({ error: "创始人、管理员及当前操作者账号受保护。" }, { status: 403 });
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT mp.id,mp.role,mp.status,u.role AS auth_role,u.status AS auth_status
       FROM member_profiles mp
       JOIN "user" u ON u.id=mp.id
       WHERE mp.id=$1
       FOR UPDATE OF mp,u`,
      [targetId]
    );

    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "目标账号不存在。" }, { status: 404 });
    }

    const account = current.rows[0];
    if (
      account.role !== "member" ||
      account.auth_role !== "member" ||
      protectedIds.includes(targetId)
    ) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "仅普通用户账号可由此入口冻结；管理员、创始人及系统账号受保护。" }, { status: 403 });
    }
    if (account.status !== "active" || account.auth_status !== "active") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "目标账号并非正常状态；请刷新账号列表后核实。" }, { status: 409 });
    }

    await client.query("UPDATE member_profiles SET status='suspended',updated_at=NOW() WHERE id=$1", [targetId]);
    await client.query('UPDATE "user" SET status=\'suspended\',"updatedAt"=NOW() WHERE id=$1', [targetId]);
    await client.query('DELETE FROM "session" WHERE "userId"=$1', [targetId]);
    await client.query(
      "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",
      [
        session.user.id,
        "founder.account_frozen_direct",
        targetId,
        JSON.stringify({
          previous_profile_status: account.status,
          previous_auth_status: account.auth_status,
          new_status: "suspended",
          sessions_revoked: true,
          reason: body.reason.trim(),
          assets_frozen: false,
          asset_freeze_note: "LYM has no integrated custody or asset-control provider; no external assets were frozen.",
        }),
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({
      ok: true,
      id: targetId,
      accountStatus: "suspended",
      sessionsRevoked: true,
      assetsFrozen: false,
      assetFreezeNote: "LYM 当前未接入资金托管或资产控制服务，不能冻结外部钱包或第三方平台资产。",
    });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "服务暂时不可用，未能完成冻结操作。" }, { status: 503 });
  } finally {
    client.release();
  }
}
