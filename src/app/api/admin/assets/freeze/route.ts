import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasSuperAdminAccess } from "@/lib/admin-auth";

export const runtime = "nodejs";

const schema = z.object({
  userId: z.string().min(1).max(128),
  action: z.enum(["freeze","unfreeze"]),
  reason: z.string().trim().min(10).max(2000),
  expectedVersion: z.number().int().nonnegative(),
}).strict();

export async function POST(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) return NextResponse.json({ error:"仅唯一创始人可以冻结或解冻客户资产。" },{status:403});
  const session=await auth.api.getSession({headers:await headers()});
  if(!session?.user?.id) return NextResponse.json({error:"请先登录。"},{status:401});
  const raw=await request.text();
  if(raw.length>4096) return NextResponse.json({error:"请求体过大。"},{status:413});
  let body:unknown;
  try{body=JSON.parse(raw);}catch{return NextResponse.json({error:"请求格式无效。"},{status:400});}
  const parsed=schema.safeParse(body);
  if(!parsed.success) return NextResponse.json({error:"冻结操作参数无效。",details:parsed.error.flatten()},{status:400});

  const client=await getPool().connect();
  try{
    await client.query("BEGIN");
    const target=await client.query(
      `SELECT u.id,u.role,u.status,mp.role AS profile_role,mp.status AS profile_status
         FROM "user" u JOIN member_profiles mp ON mp.id=u.id
        WHERE u.id=$1 FOR UPDATE OF u,mp`,
      [parsed.data.userId]
    );
    if(!target.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"客户账号不存在。"},{status:404});}
    if(target.rows[0].role!=="member"||target.rows[0].profile_role!=="member"){
      await client.query("ROLLBACK");return NextResponse.json({error:"系统、管理员和创始人账号不可通过此接口冻结资产。"},{status:403});
    }
    const control=await client.query("SELECT is_frozen,version FROM user_asset_controls WHERE user_id=$1 FOR UPDATE",[parsed.data.userId]);
    if(!control.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"资产安全控制记录缺失。"},{status:409});}
    if(Number(control.rows[0].version)!==parsed.data.expectedVersion){
      await client.query("ROLLBACK");return NextResponse.json({error:"资产控制版本已变化，请刷新后重试。"},{status:409});
    }
    const shouldFreeze=parsed.data.action==="freeze";
    if(Boolean(control.rows[0].is_frozen)===shouldFreeze){
      await client.query("ROLLBACK");return NextResponse.json({error:shouldFreeze?"资产已经冻结。":"资产当前未冻结。"},{status:409});
    }
    const updated=await client.query(
      `UPDATE user_asset_controls
          SET is_frozen=$2,freeze_reason=$3,frozen_by=$4,
              frozen_at=CASE WHEN $2 THEN now() ELSE NULL END,
              updated_at=now(),version=version+1
        WHERE user_id=$1 AND version=$5
        RETURNING user_id,is_frozen,freeze_reason,frozen_by,frozen_at,updated_at,version`,
      [parsed.data.userId,shouldFreeze,shouldFreeze?parsed.data.reason:null,shouldFreeze?session.user.id:null,parsed.data.expectedVersion]
    );
    if(!updated.rowCount) throw new Error("ASSET_CONTROL_VERSION_CONFLICT");
    await client.query(
      `INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata)
       VALUES($1,$2,$3,$4::jsonb)`,
      [session.user.id,shouldFreeze?"asset.account_frozen":"asset.account_unfrozen",parsed.data.userId,
       JSON.stringify({reason:parsed.data.reason,version:updated.rows[0].version,loginStatusUnchanged:true})]
    );
    await client.query("COMMIT");
    return NextResponse.json({ok:true,control:updated.rows[0],note:"资产冻结仅限制账本入账；该操作不会自动冻结登录账号。"});
  }catch(error){
    await client.query("ROLLBACK").catch(()=>undefined);
    const code=error instanceof Error?error.message:"ASSET_CONTROL_UPDATE_FAILED";
    return NextResponse.json({error:code==="ASSET_CONTROL_VERSION_CONFLICT"?"资产控制版本冲突，请刷新后重试。":"资产控制服务暂时不可用。",code},{status:409});
  }finally{client.release();}
}
