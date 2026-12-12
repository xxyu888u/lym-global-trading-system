import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasSuperAdminAccess } from "@/lib/admin-auth";
export const runtime="nodejs";

export async function GET(){
 if(!(await hasSuperAdminAccess())) return NextResponse.json({error:"Forbidden: owner only"},{status:403});
 try{
  const result=await getPool().query("SELECT id,email,display_name,role,status,created_at FROM member_profiles WHERE role='admin' OR id=ANY($1::text[]) ORDER BY role DESC,created_at ASC",[(process.env.SUPER_ADMIN_USER_IDS||"").split(",").map(x=>x.trim()).filter(Boolean)]);
  return NextResponse.json({administrators:result.rows});
 }catch{return NextResponse.json({error:"Service temporarily unavailable"},{status:503});}
}

export async function PATCH(request:NextRequest){
 if(!(await hasSuperAdminAccess())) return NextResponse.json({error:"Forbidden: owner only"},{status:403});
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user?.id) return NextResponse.json({error:"Unauthorized"},{status:401});
 const body=await request.json().catch(()=>null);
 if(!body||typeof body.id!=="string"||body.id.length<1||body.id.length>128||!["admin","member"].includes(body.status)) return NextResponse.json({error:"Invalid administrator update"},{status:400});
 if((process.env.SUPER_ADMIN_USER_IDS||"").split(",").map(x=>x.trim()).includes(body.id)) return NextResponse.json({error:"Owner account is immutable through this endpoint"},{status:403});
 const client=await getPool().connect();
 try{
  await client.query("BEGIN");
  const current=await client.query("SELECT id,role,status FROM member_profiles WHERE id=$1 FOR UPDATE",[body.id]);
  if(!current.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"Member not found"},{status:404});}
  if(current.rows[0].status!=="active"&&body.status==="admin"){await client.query("ROLLBACK");return NextResponse.json({error:"Only active members can become administrators"},{status:409});}
  if(current.rows[0].role===body.status){await client.query("COMMIT");return NextResponse.json({ok:true,unchanged:true});}
  await client.query("UPDATE member_profiles SET role=$1,updated_at=NOW() WHERE id=$2",[body.status,body.id]);
  await client.query("INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",[session.user.id,"administrator.role_changed",body.id,JSON.stringify({previous_role:current.rows[0].role,new_role:body.status})]);
  await client.query("COMMIT");
  return NextResponse.json({ok:true,id:body.id,role:body.status});
 }catch{await client.query("ROLLBACK").catch(()=>undefined);return NextResponse.json({error:"Service temporarily unavailable"},{status:503});}
 finally{client.release();}
}
