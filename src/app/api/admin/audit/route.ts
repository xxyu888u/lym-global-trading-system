import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { hasAdminAccess } from "@/lib/admin-auth";
export const runtime="nodejs";
export async function GET(request:NextRequest){
 if(!(await hasAdminAccess())) return NextResponse.json({error:"Unauthorized"},{status:401});
 const raw=Number(request.nextUrl.searchParams.get("limit")||"50");
 const limit=Number.isInteger(raw)?Math.min(Math.max(raw,1),100):50;
 const rawBefore=request.nextUrl.searchParams.get("before");
 const before=rawBefore&&/^\d+$/.test(rawBefore)?rawBefore:null;
 try{
  const result=await getPool().query("SELECT id,actor_user_id,event_type,subject_id,metadata,created_at FROM audit_events WHERE ($1::bigint IS NULL OR id<$1::bigint) ORDER BY id DESC LIMIT $2",[before,limit]);
  return NextResponse.json({events:result.rows,limit,nextBefore:result.rows.length===limit?String(result.rows[result.rows.length-1].id):null});
 }catch{return NextResponse.json({error:"Service temporarily unavailable"},{status:503});}
}
