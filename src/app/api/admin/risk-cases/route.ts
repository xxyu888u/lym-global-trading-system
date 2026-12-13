import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasAdminAccess, hasAIManagerAccess, hasSuperAdminAccess } from "@/lib/admin-auth";

export const runtime = "nodejs";
const categories = ["suspected_fraud", "sanctions_risk", "abuse", "other"] as const;
const founderIds = () => (process.env.SUPER_ADMIN_USER_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const adminIds = () => (process.env.ADMIN_USER_IDS || "").split(",").map(x => x.trim()).filter(Boolean);

export async function GET() {
  if (!(await hasAdminAccess()) && !(await hasAIManagerAccess())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await getPool().query(
      `SELECT c.id,c.subject_user_id,su.username AS subject_username,su.email AS subject_email,
        c.reporter_user_id,ru.username AS reporter_username,ru.email AS reporter_email,
        c.category,c.evidence_summary,c.status,c.decision_note,c.decided_by,c.decided_at,c.created_at
       FROM risk_cases c
       JOIN "user" su ON su.id=c.subject_user_id
       JOIN "user" ru ON ru.id=c.reporter_user_id
       ORDER BY CASE c.status WHEN 'pending' THEN 0 ELSE 1 END,c.created_at DESC
       LIMIT 100`
    );
    return NextResponse.json({ cases: result.rows });
  } catch {
    return NextResponse.json({ error: "Risk case service temporarily unavailable" }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!(await hasAIManagerAccess())) return NextResponse.json({ error: "仅唯一 AI 管理身份可以提交风险上报。" }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.subjectUserId !== "string" || body.subjectUserId.length < 1 || body.subjectUserId.length > 128 ||
      typeof body.category !== "string" || !categories.includes(body.category as typeof categories[number]) ||
      typeof body.evidenceSummary !== "string" || body.evidenceSummary.trim().length < 20 || body.evidenceSummary.length > 4000) {
    return NextResponse.json({ error: "请提供有效的目标账号、风险类别和至少20字的证据摘要。" }, { status: 400 });
  }
  const subjectUserId = body.subjectUserId.trim();
  if (subjectUserId === session.user.id) return NextResponse.json({ error: "不能对自己的账号提交风险上报。" }, { status: 400 });
  try {
    const target = await getPool().query(
      `SELECT u.id,u.status,u.role,mp.status AS profile_status,mp.role AS profile_role
       FROM "user" u LEFT JOIN member_profiles mp ON mp.id=u.id WHERE u.id=$1 LIMIT 1`,
      [subjectUserId]
    );
    if (!target.rowCount) return NextResponse.json({ error: "目标账号不存在。" }, { status: 404 });
    const account = target.rows[0];
    if (account.status !== "active" || account.profile_status !== "active") {
      return NextResponse.json({ error: "目标账号当前不是正常状态，不能重复提交风险上报。" }, { status: 409 });
    }
    if (account.role !== "member" || account.profile_role !== "member" ||
        founderIds().includes(subjectUserId) || adminIds().includes(subjectUserId)) {
      return NextResponse.json({ error: "管理员、创始人及系统角色账号受保护。" }, { status: 403 });
    }
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO risk_cases(subject_user_id,reporter_user_id,category,evidence_summary)
         VALUES($1,$2,$3,$4) RETURNING id,status,created_at`,
        [subjectUserId,session.user.id,body.category,body.evidenceSummary.trim()]
      );
      await client.query(
        "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",
        [session.user.id,"risk_case.reported",subjectUserId,JSON.stringify({case_id:inserted.rows[0].id,category:body.category,evidence_length:body.evidenceSummary.trim().length,account_frozen:false})]
      );
      await client.query("COMMIT");
      return NextResponse.json({ ok:true, case:inserted.rows[0], note:"风险上报已记录，账号尚未冻结；案件进入创始人独立审批队列。" }, { status:201 });
    } catch {
      await client.query("ROLLBACK").catch(()=>undefined);
      return NextResponse.json({ error:"Risk case service temporarily unavailable" }, { status:503 });
    } finally { client.release(); }
  } catch {
    return NextResponse.json({ error:"Risk case service temporarily unavailable" }, { status:503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) return NextResponse.json({ error:"仅唯一创始人可以审批风险案件。" }, { status:403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error:"Unauthorized" }, { status:401 });
  const body = await request.json().catch(()=>null);
  if (!body || typeof body.caseId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.caseId) ||
      !["approved","rejected"].includes(body.decision) ||
      typeof body.note !== "string" || body.note.trim().length < 10 || body.note.length > 2000) {
    return NextResponse.json({ error:"案件编号、审批决定及至少10字的审核依据均为必填。" }, { status:400 });
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const caseResult = await client.query(
      "SELECT id,subject_user_id,reporter_user_id,category,status FROM risk_cases WHERE id=$1 FOR UPDATE",
      [body.caseId]
    );
    if (!caseResult.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error:"风险案件不存在。" }, { status:404 });
    }
    const riskCase = caseResult.rows[0];
    if (riskCase.status !== "pending") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error:"该风险案件已处理，不能重复审批。" }, { status:409 });
    }
    if (riskCase.reporter_user_id === session.user.id) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error:"审批人与上报人必须是不同的人；不能审批自己提交的案件。" }, { status:403 });
    }
    const userResult = await client.query('SELECT id,role,status FROM "user" WHERE id=$1 FOR UPDATE',[riskCase.subject_user_id]);
    const profileResult = await client.query("SELECT role,status FROM member_profiles WHERE id=$1 FOR UPDATE",[riskCase.subject_user_id]);
    if (!userResult.rowCount || !profileResult.rowCount || userResult.rows[0].status !== "active" || profileResult.rows[0].status !== "active") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error:"目标账号已不存在或状态已变化；请重新核实后再处理。" }, { status:409 });
    }
    if (userResult.rows[0].role !== "member" || profileResult.rows[0].role !== "member" ||
        founderIds().includes(riskCase.subject_user_id) || adminIds().includes(riskCase.subject_user_id)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error:"管理员、创始人及系统角色账号受保护。" }, { status:403 });
    }
    if (body.decision === "approved") {
      await client.query("UPDATE member_profiles SET status='suspended',updated_at=NOW() WHERE id=$1",[riskCase.subject_user_id]);
      await client.query('UPDATE "user" SET status=\'suspended\',"updatedAt"=NOW() WHERE id=$1',[riskCase.subject_user_id]);
      await client.query('DELETE FROM "session" WHERE "userId"=$1',[riskCase.subject_user_id]);
    }
    await client.query(
      "UPDATE risk_cases SET status=$1,decision_note=$2,decided_by=$3,decided_at=NOW(),updated_at=NOW() WHERE id=$4",
      [body.decision,body.note.trim(),session.user.id,body.caseId]
    );
    await client.query(
      "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",
      [session.user.id,body.decision==="approved"?"risk_case.approved_account_suspended":"risk_case.rejected",riskCase.subject_user_id,JSON.stringify({case_id:body.caseId,category:riskCase.category,reporter_user_id:riskCase.reporter_user_id,sessions_revoked:body.decision==="approved",assets_frozen:false,decision_note:body.note.trim()})]
    );
    await client.query("COMMIT");
    return NextResponse.json({ok:true,caseId:body.caseId,status:body.decision,accountStatus:body.decision==="approved"?"suspended":"unchanged",assetsFrozen:false});
  } catch {
    await client.query("ROLLBACK").catch(()=>undefined);
    return NextResponse.json({error:"Risk case service temporarily unavailable"}, {status:503});
  } finally { client.release(); }
}
