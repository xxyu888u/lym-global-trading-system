import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasAdminAccess, hasSuperAdminAccess } from "@/lib/admin-auth";
export const runtime = "nodejs";

async function ensureMembershipColumn() {
  await getPool().query("ALTER TABLE member_profiles ADD COLUMN IF NOT EXISTS membership_tier VARCHAR(20) NOT NULL DEFAULT 'free' CHECK (membership_tier IN ('free','daily','monthly','yearly','lifetime'))");
}

export async function GET(request: NextRequest) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const status = request.nextUrl.searchParams.get("status");
  if (status && !["pending", "active", "suspended", "deleted"].includes(status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 120);
  const raw = Number(request.nextUrl.searchParams.get("limit") || "100");
  const limit = Number.isInteger(raw) ? Math.min(Math.max(raw, 1), 100) : 100;
  try {
    await ensureMembershipColumn();
    const result = await getPool().query(
      "SELECT id,email,display_name,role,status,membership_tier,created_at,updated_at FROM member_profiles WHERE ($1::text IS NULL OR status=$1) AND ($2::text='' OR COALESCE(email,'') ILIKE '%'||$2||'%' OR COALESCE(display_name,'') ILIKE '%'||$2||'%' OR id::text ILIKE '%'||$2||'%') ORDER BY created_at DESC LIMIT $3",
      [status, q, limit]
    );
    return NextResponse.json({ members: result.rows, limit });
  } catch { return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 }); }
}

export async function PATCH(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) return NextResponse.json({ error: "仅创始人可以管理用户状态和会员等级" }, { status: 403 });
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || body.id.length < 1 || body.id.length > 128) return NextResponse.json({ error: "Invalid member update" }, { status: 400 });
  const isStatusChange = ["active", "suspended"].includes(body.status);
  const isTierChange = ["free", "daily", "monthly", "yearly", "lifetime"].includes(body.membershipTier);
  if (!isStatusChange && !isTierChange) return NextResponse.json({ error: "Invalid member update" }, { status: 400 });
  if (body.id === session.user.id) return NextResponse.json({ error: "不能修改当前创始人账号" }, { status: 403 });

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("ALTER TABLE member_profiles ADD COLUMN IF NOT EXISTS membership_tier VARCHAR(20) NOT NULL DEFAULT 'free' CHECK (membership_tier IN ('free','daily','monthly','yearly','lifetime'))");
    const current = await client.query("SELECT id,role,status,membership_tier FROM member_profiles WHERE id=$1 FOR UPDATE", [body.id]);
    if (!current.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({ error: "Member not found" }, { status: 404 }); }
    const previous = current.rows[0];
    const protectedIds = (process.env.SUPER_ADMIN_USER_IDS || "").split(",").map(v=>v.trim()).filter(Boolean);
    if (previous.role === "admin" || protectedIds.includes(body.id)) { await client.query("ROLLBACK"); return NextResponse.json({ error: "管理员及创始人账号受保护" }, { status: 403 }); }
    if (isStatusChange && previous.status === body.status) { await client.query("COMMIT"); return NextResponse.json({ ok: true, unchanged: true }); }
    if (isTierChange && previous.membership_tier === body.membershipTier) { await client.query("COMMIT"); return NextResponse.json({ ok: true, unchanged: true }); }
    if (isStatusChange) {
      await client.query("UPDATE member_profiles SET status=$1,updated_at=NOW() WHERE id=$2", [body.status, body.id]);
      await client.query('UPDATE "user" SET status=$1, "updatedAt"=NOW() WHERE id=$2', [body.status, body.id]);
      if (body.status === "suspended") await client.query('DELETE FROM "session" WHERE "userId"=$1', [body.id]);
      await client.query("INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)", [session.user.id,"member.status_changed",body.id,JSON.stringify({previous_status:previous.status,new_status:body.status, sessions_revoked:body.status==="suspended"})]);
    } else {
      await client.query("UPDATE member_profiles SET membership_tier=$1,updated_at=NOW() WHERE id=$2", [body.membershipTier, body.id]);
      await client.query("INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)", [session.user.id,"member.membership_changed",body.id,JSON.stringify({previous_tier:previous.membership_tier||"free",new_tier:body.membershipTier})]);
    }
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, id: body.id, ...(isStatusChange ? {status:body.status} : {membershipTier:body.membershipTier}) });
  } catch { await client.query("ROLLBACK").catch(()=>undefined); return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 }); }
  finally { client.release(); }
}
