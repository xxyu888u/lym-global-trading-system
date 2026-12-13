import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { getUniqueFounderUserId, hasAIManagerAccess, hasSuperAdminAccess } from "@/lib/admin-auth";

export const runtime = "nodejs";

const amountSchema = z.string()
  .regex(/^(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,18})?$/)
  .refine((value) => /[1-9]/.test(value), "金额必须大于零");

const createSchema = z.object({
  requestKey: z.string().min(12).max(160),
  operationType: z.enum(["deposit_credit","withdrawal","internal_transfer","fee_adjustment","refund","custody_release","settlement"]),
  assetCode: z.string().regex(/^[A-Z0-9]{2,24}$/),
  amount: amountSchema,
  subjectUserId: z.string().min(1).max(128),
  beneficiarySnapshot: z.object({
    beneficiaryReference: z.string().min(8).max(160),
  }).strict(),
  operationPayload: z.object({
    purpose: z.string().trim().min(3).max(200),
    sourceAccountReference: z.string().min(8).max(160).optional(),
    destinationAccountReference: z.string().min(8).max(160).optional(),
    invoiceReference: z.string().min(8).max(160).optional(),
    targetUserId: z.string().min(1).max(128).optional(),
    tradeMatchId: z.string().uuid().optional(),
    feePayer: z.enum(["buyer","seller"]).optional(),
    withdrawalExecutionReference: z.string().regex(/^[A-Za-z0-9:_-]{8,160}$/).optional(),
  }).strict(),
  evidenceReference: z.string().trim().min(8).max(255),
}).strict();

const decisionSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["approved","rejected"]),
  note: z.string().trim().min(10).max(2000),
}).strict();

function normalizeAmount(value: string): string {
  const [whole, fraction = ""] = value.split(".");
  const trimmed = fraction.replace(/0+$/, "");
  return trimmed ? whole + "." + trimmed : whole;
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string, unknown>;
  return "{" + Object.keys(object).sort().map((key) => JSON.stringify(key) + ":" + canonical(object[key])).join(",") + "}";
}

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error:"请先登录。" },{status:401});
  const founder = await hasSuperAdminAccess();
  const ai = founder ? false : await hasAIManagerAccess();
  if (!founder && !ai) return NextResponse.json({ error:"无权查看资金审批记录。" },{status:403});
  try {
    const result = founder
      ? await getPool().query(
          `SELECT id,request_key,requester_user_id,operation_type,asset_code,amount::text,
                  subject_user_id,beneficiary_snapshot,evidence_reference,status,approver_user_id,
                  decision_note,requested_at,decided_at,expires_at,consumed_at,execution_reference
             FROM financial_operation_requests ORDER BY requested_at DESC LIMIT 200`)
      : await getPool().query(
          `SELECT id,request_key,requester_user_id,operation_type,asset_code,amount::text,
                  subject_user_id,beneficiary_snapshot,evidence_reference,status,approver_user_id,
                  decision_note,requested_at,decided_at,expires_at,consumed_at,execution_reference
             FROM financial_operation_requests WHERE requester_user_id=$1 ORDER BY requested_at DESC LIMIT 100`,
          [session.user.id]);
    return NextResponse.json({ requests:result.rows, liveExecutionEnabled:false });
  } catch {
    return NextResponse.json({ error:"资金审批服务暂时不可用。" },{status:503});
  }
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error:"请先登录。" },{status:401});
  const isFounder = await hasSuperAdminAccess();
  const isAi = isFounder ? false : await hasAIManagerAccess();
  if (isFounder) return NextResponse.json({ error:"创始人不能审批自己提交的申请。" },{status:403});
  if (!isAi) {
    const actor = await getPool().query(
      `SELECT 1 FROM "user" u JOIN member_profiles mp ON mp.id=u.id
        WHERE u.id=$1 AND u.role='member' AND mp.role='member'
          AND u.status='active' AND mp.status='active'`,
      [session.user.id]);
    if (!actor.rowCount) return NextResponse.json({error:"仅正常会员或唯一 AI 管理身份可以提交申请。"},{status:403});
  }
  const raw = await request.text();
  if (raw.length > 16000) return NextResponse.json({error:"请求体过大。"},{status:413});
  let body: unknown;
  try { body=JSON.parse(raw); } catch { return NextResponse.json({error:"请求格式无效。"},{status:400}); }
  const parsed=createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({error:"申请字段无效。",details:parsed.error.flatten()},{status:400});
  const data=parsed.data;
  const founderId=getUniqueFounderUserId();
  if (!founderId || founderId===session.user.id) return NextResponse.json({error:"创始人审批身份未正确配置；申请已拒绝。"},{status:503});
  const normalized = {
    operationType:data.operationType, assetCode:data.assetCode, amount:normalizeAmount(data.amount),
    subjectUserId:data.subjectUserId, beneficiarySnapshot:data.beneficiarySnapshot,
    operationPayload:data.operationPayload, evidenceReference:data.evidenceReference,
  };
  const payloadHash=createHash("sha256").update(canonical(normalized)).digest("hex");
  const expiresAt=new Date(Date.now()+24*60*60*1000);
  try {
    const subject=await getPool().query(
      `SELECT u.id FROM "user" u JOIN member_profiles mp ON mp.id=u.id
        WHERE u.id=$1 AND u.status='active' AND mp.status='active'
          AND u.role='member' AND mp.role='member' AND u.id<>$2`,
      [data.subjectUserId,founderId]);
    if (!subject.rowCount) return NextResponse.json({error:"资金所属账号不存在或未激活。"},{status:404});
    if (!isAi && data.subjectUserId !== session.user.id) {
      return NextResponse.json({error:"普通会员只能为自己的资金提交申请。"},{status:403});
    }
    if (data.operationType === "custody_release" && !data.operationPayload.withdrawalExecutionReference) {
      return NextResponse.json({error:"托管放款必须绑定一笔已批准的提现执行编号。"},{status:400});
    }
    if (data.operationType === "internal_transfer") {
      const targetUserId=data.operationPayload.targetUserId;
      if (!targetUserId || targetUserId===data.subjectUserId) {
        return NextResponse.json({error:"内部转账必须指定不同的目标用户。"},{status:400});
      }
      const target=await getPool().query(
        `SELECT u.id FROM "user" u JOIN member_profiles mp ON mp.id=u.id
          WHERE u.id=$1 AND u.role='member' AND mp.role='member'
            AND u.status='active' AND mp.status='active'`,
        [targetUserId]);
      if(!target.rowCount) return NextResponse.json({error:"内部转账目标账号不存在或未激活。"},{status:404});
    }
    if (data.operationType === "settlement") {
      const matchId=data.operationPayload.tradeMatchId;
      const feePayer=data.operationPayload.feePayer;
      if (!matchId || !feePayer) {
        return NextResponse.json({error:"成交结算必须绑定成交编号和1%服务费承担方。"},{status:400});
      }
      const match=await getPool().query(
        `SELECT m.execution_mode,m.quote_notional::text,maker.user_id AS maker_user_id,maker.side AS maker_side,
                taker.user_id AS taker_user_id,taker.side AS taker_side
           FROM trade_matches m JOIN trade_orders maker ON maker.id=m.maker_order_id
           JOIN trade_orders taker ON taker.id=m.taker_order_id WHERE m.id=$1`,
        [matchId]);
      if(!match.rowCount || match.rows[0].execution_mode!=="live") {
        return NextResponse.json({error:"只能为真实模式成交创建结算审批，模拟成交不涉及真实资产。"},{status:409});
      }
      const row=match.rows[0];
      const payer=feePayer==="buyer"
        ? (row.maker_side==="buy"?row.maker_user_id:row.taker_user_id)
        : (row.maker_side==="sell"?row.maker_user_id:row.taker_user_id);
      if(payer!==data.subjectUserId || normalizeAmount(data.amount)!==normalizeAmount(row.quote_notional)) {
        return NextResponse.json({error:"结算审批的服务费承担方或成交金额与成交记录不一致。"},{status:409});
      }
    }
    const result=await getPool().query(
      `INSERT INTO financial_operation_requests
        (request_key,requester_user_id,operation_type,asset_code,amount,subject_user_id,
         beneficiary_snapshot,operation_payload,payload_sha256,evidence_reference,expires_at)
       VALUES($1,$2,$3,$4,$5::numeric,$6,$7::jsonb,$8::jsonb,$9,$10,$11)
       ON CONFLICT(request_key) DO NOTHING
       RETURNING id,status,request_key,payload_sha256,requested_at,expires_at`,
      [data.requestKey,session.user.id,data.operationType,data.assetCode,normalizeAmount(data.amount),data.subjectUserId,
       JSON.stringify(data.beneficiarySnapshot),JSON.stringify(data.operationPayload),payloadHash,data.evidenceReference,expiresAt.toISOString()]);
    if (!result.rowCount) {
      const prior=await getPool().query(
        "SELECT id,requester_user_id,payload_sha256,status FROM financial_operation_requests WHERE request_key=$1",
        [data.requestKey]);
      if (!prior.rowCount || prior.rows[0].requester_user_id!==session.user.id || prior.rows[0].payload_sha256!==payloadHash) {
        return NextResponse.json({error:"申请幂等键冲突。"},{status:409});
      }
      return NextResponse.json({ok:true,duplicate:true,request:prior.rows[0],fundsMoved:false},{status:200});
    }
    return NextResponse.json({ok:true,request:result.rows[0],fundsMoved:false,note:"申请已提交，尚未发生充值、扣款、转账、提现或结算；等待创始人审批。"},{status:201});
  } catch {
    return NextResponse.json({error:"资金审批服务暂时不可用。"},{status:503});
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) return NextResponse.json({error:"仅唯一创始人可以审批资金操作。"},{status:403});
  const session=await auth.api.getSession({headers:await headers()});
  if (!session?.user?.id) return NextResponse.json({error:"请先登录。"},{status:401});
  const raw=await request.text();
  if (raw.length>8192) return NextResponse.json({error:"请求体过大。"},{status:413});
  let body:unknown;
  try {body=JSON.parse(raw);} catch {return NextResponse.json({error:"请求格式无效。"},{status:400});}
  const parsed=decisionSchema.safeParse(body);
  if(!parsed.success) return NextResponse.json({error:"审批字段无效。",details:parsed.error.flatten()},{status:400});
  const client=await getPool().connect();
  try {
    await client.query("BEGIN");
    const selected=await client.query(
      "SELECT id,requester_user_id,status,expires_at FROM financial_operation_requests WHERE id=$1 FOR UPDATE",
      [parsed.data.requestId]);
    if(!selected.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"申请不存在。"},{status:404});}
    const row=selected.rows[0];
    if(row.requester_user_id===session.user.id){await client.query("ROLLBACK");return NextResponse.json({error:"创始人不能审批自己提交的申请。"},{status:403});}
    if(row.status!=="pending"){await client.query("ROLLBACK");return NextResponse.json({error:"申请已处理，不能重复审批。"},{status:409});}
    if(new Date(row.expires_at).getTime()<=Date.now()){await client.query("ROLLBACK");return NextResponse.json({error:"申请已过期。"},{status:409});}
    const updated=await client.query(
      `UPDATE financial_operation_requests
          SET status=$1,approver_user_id=$2,decision_note=$3,decided_at=now()
        WHERE id=$4 AND status='pending'
        RETURNING id,status,approver_user_id,decided_at,decision_note`,
      [parsed.data.decision,session.user.id,parsed.data.note,parsed.data.requestId]);
    await client.query("COMMIT");
    return NextResponse.json({ok:true,request:updated.rows[0],fundsMoved:false,note:"审批记录已保存；审批本身不会移动资金。"});
  } catch {
    await client.query("ROLLBACK").catch(()=>undefined);
    return NextResponse.json({error:"资金审批服务暂时不可用。"},{status:503});
  } finally {client.release();}
}
