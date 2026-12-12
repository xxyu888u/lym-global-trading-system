import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasAdminAccess, hasSuperAdminAccess } from "@/lib/admin-auth";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const status = request.nextUrl.searchParams.get("status");
  if (status && !["pending", "active", "suspended", "deleted"].includes(status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 120);
  const raw = Number(request.nextUrl.searchParams.get("limit") || "100");
  const limit = Number.isInteger(raw) ? Math.min(Math.max(raw, 1), 100) : 100;
  try {
    const result = await getPool().query(
      `SELECT mp.id,mp.email,mp.display_name,
        CASE WHEN mp.role='ai_operator' OR u.role='ai_operator' THEN 'ai_operator'
             WHEN mp.role='admin' OR u.role='admin' THEN 'admin' ELSE mp.role END AS role,
        CASE WHEN mp.status='deleted' OR u.status='deleted' THEN 'deleted'
             WHEN mp.status='suspended' OR u.status='suspended' THEN 'suspended'
             WHEN mp.status='pending' OR u.status='pending' THEN 'pending' ELSE mp.status END AS status,
        COALESCE(ent.tier,mp.membership_tier,'free') AS membership_tier,
        mp.created_at,mp.updated_at
       FROM member_profiles mp
       JOIN "user" u ON u.id=mp.id
       LEFT JOIN LATERAL (
         SELECT tier FROM membership_entitlements
         WHERE user_id=mp.id AND status='active' AND starts_at<=NOW()
           AND (tier='lifetime' OR expires_at>NOW())
         ORDER BY CASE tier WHEN 'lifetime' THEN 4 WHEN 'yearly' THEN 3 WHEN 'monthly' THEN 2 ELSE 1 END DESC
         LIMIT 1
       ) ent ON TRUE
       WHERE ($1::text IS NULL OR
         CASE WHEN mp.status='deleted' OR u.status='deleted' THEN 'deleted'
              WHEN mp.status='suspended' OR u.status='suspended' THEN 'suspended'
              WHEN mp.status='pending' OR u.status='pending' THEN 'pending' ELSE mp.status END=$1)
         AND ($2::text='' OR COALESCE(mp.email,'') ILIKE '%'||$2||'%'
           OR COALESCE(mp.display_name,'') ILIKE '%'||$2||'%' OR mp.id ILIKE '%'||$2||'%')
       ORDER BY mp.created_at DESC LIMIT $3`,
      [status, q, limit]
    );
    return NextResponse.json({ members: result.rows, limit });
  } catch { return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 }); }
}

export async function PATCH(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) return NextResponse.json({ error: "仅创始人可以管理用户状态和会员等级" }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || body.id.length < 1 || body.id.length > 128) return NextResponse.json({ error: "Invalid member update" }, { status: 400 });
  if (body.status === "suspended") return NextResponse.json({ error: "账号冻结必须先提交风险证据，并由创始人独立审批；此接口不直接冻结账号。" }, { status: 409 });
  const isStatusChange = body.status === "active";
  const isTierChange = ["free", "daily", "monthly", "yearly", "lifetime"].includes(body.membershipTier);
  if (!isStatusChange && !isTierChange) return NextResponse.json({ error: "Invalid member update" }, { status: 400 });
  if (body.id === session.user.id) return NextResponse.json({ error: "不能修改当前创始人账号" }, { status: 403 });

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const current = await client.query("SELECT mp.id,mp.role,mp.status,mp.membership_tier,u.role AS auth_role,u.status AS auth_status FROM member_profiles mp JOIN \"user\" u ON u.id=mp.id WHERE mp.id=$1 FOR UPDATE OF mp,u", [body.id]);
    if (!current.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({ error: "Member not found" }, { status: 404 }); }
    const previous = current.rows[0];
    const protectedIds = [
      ...(process.env.SUPER_ADMIN_USER_IDS || "").split(","),
      ...(process.env.ADMIN_USER_IDS || "").split(","),
    ].map(v=>v.trim()).filter(Boolean);
    if (previous.role !== "member" || previous.auth_role !== "member" || protectedIds.includes(body.id)) { await client.query("ROLLBACK"); return NextResponse.json({ error: "管理员、创始人及系统账号受保护" }, { status: 403 }); }

    if (isStatusChange) {
      if (previous.status !== "suspended" || previous.auth_status !== "suspended") { await client.query("ROLLBACK"); return NextResponse.json({ error: "只能恢复已冻结账号；待激活或已删除账号不能通过此接口恢复" }, { status: 409 }); }
      await client.query("UPDATE member_profiles SET status=$1,updated_at=NOW() WHERE id=$2", [body.status, body.id]);
      await client.query('UPDATE "user" SET status=$1, "updatedAt"=NOW() WHERE id=$2', [body.status, body.id]);
      await client.query("INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)", [session.user.id,"member.status_changed",body.id,JSON.stringify({previous_status:previous.status,new_status:body.status,sessions_revoked:body.status==="suspended"})]);
    } else {
      if (previous.status !== "active" || previous.auth_status !== "active") { await client.query("ROLLBACK"); return NextResponse.json({ error: "只有正常状态的账号可以调整会员等级" }, { status: 409 }); }
      const tier = body.membershipTier as string;
      const existingTier = await client.query(
        "SELECT tier FROM membership_entitlements WHERE user_id=$1 AND status='active' AND starts_at<=NOW() AND (tier='lifetime' OR expires_at>NOW()) ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
        [body.id]
      );
      const oldTier = existingTier.rows[0]?.tier || previous.membership_tier || "free";
      if (oldTier === tier) { await client.query("COMMIT"); return NextResponse.json({ ok: true, unchanged: true }); }
      await client.query("UPDATE membership_entitlements SET status='revoked',updated_at=NOW() WHERE user_id=$1 AND status='active'", [body.id]);
      if (tier !== "free") {
        await client.query(
          `INSERT INTO membership_entitlements(user_id,tier,status,starts_at,expires_at)
           VALUES($1,$2,'active',NOW(),
             CASE $2 WHEN 'daily' THEN NOW()+INTERVAL '1 day'
               WHEN 'monthly' THEN NOW()+INTERVAL '1 month'
               WHEN 'yearly' THEN NOW()+INTERVAL '1 year'
               WHEN 'lifetime' THEN NULL END)`,
          [body.id,tier]
        );
      }
      await client.query("UPDATE member_profiles SET membership_tier=$1,updated_at=NOW() WHERE id=$2", [tier, body.id]);
      await client.query("INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)", [session.user.id,"member.membership_changed",body.id,JSON.stringify({previous_tier:oldTier,new_tier:tier,source:"founder_manual_grant"})]);
    }
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, id: body.id, ...(isStatusChange ? {status:body.status} : {membershipTier:body.membershipTier}) });
  } catch { await client.query("ROLLBACK").catch(()=>undefined); return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 }); }
  finally { client.release(); }
}
