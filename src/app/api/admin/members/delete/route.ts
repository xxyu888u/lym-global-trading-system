import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasSuperAdminAccess } from "@/lib/admin-auth";

export const runtime = "nodejs";

/**
 * Founder-only account deletion.
 * This is a reversible-state soft deletion: preserve the identity and audit/financial
 * references, disable sign-in, and revoke all active sessions.
 */
export async function POST(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) {
    return NextResponse.json({ error: "仅创始人可以删除账号" }, { status: 403 });
  }
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || body.id.length < 1 || body.id.length > 128 || body.confirm !== "DELETE") {
    return NextResponse.json({ error: "请完成二次确认后再操作" }, { status: 400 });
  }

  const id = body.id;
  const protectedIds = [
    ...(process.env.SUPER_ADMIN_USER_IDS || "").split(","),
    ...(process.env.ADMIN_USER_IDS || "").split(","),
  ].map((value) => value.trim()).filter(Boolean);
  if (protectedIds.includes(id) || id === session.user.id) {
    return NextResponse.json({ error: "创始人、管理员及当前操作者账号受保护" }, { status: 403 });
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      "SELECT mp.id,mp.role,mp.status,u.role AS auth_role,u.status AS auth_status FROM member_profiles mp JOIN \"user\" u ON u.id=mp.id WHERE mp.id=$1 FOR UPDATE OF mp,u",
      [id]
    );
    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "账号不存在" }, { status: 404 });
    }
    const account = current.rows[0];
    if (account.status !== "suspended" || account.auth_status !== "suspended") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "只能删除已冻结账号；请先完成冻结及审批流程" }, { status: 409 });
    }
    if (account.role !== "member" || account.auth_role !== "member") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "管理员及系统角色账号受保护，不能通过此功能删除" }, { status: 403 });
    }

    await client.query(
      "UPDATE member_profiles SET status='deleted', updated_at=NOW() WHERE id=$1",
      [id]
    );
    await client.query(
      'UPDATE "user" SET status=\'deleted\', "updatedAt"=NOW() WHERE id=$1',
      [id]
    );
    await client.query('DELETE FROM "session" WHERE "userId"=$1', [id]);
    await client.query(
      "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",
      [session.user.id, "member.soft_deleted", id, JSON.stringify({
        previous_status: account.status,
        new_status: "deleted",
        deletion_type: "soft_delete",
        note: "Account disabled; audit and financial references retained.",
      })]
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, status: "deleted", message: "账号已停用并从登录会话中注销；审计及相关业务记录予以保留。" });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "服务暂时不可用，未能完成操作" }, { status: 503 });
  } finally {
    client.release();
  }
}
