import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasAdminAccess } from "@/lib/admin-auth";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
 if (!(await hasAdminAccess())) return NextResponse.json({error:"Unauthorized"},{status:401});
 try {
  const status=request.nextUrl.searchParams.get("status");
  if(status && !["pending","approved","rejected"].includes(status)) return NextResponse.json({error:"Invalid status"},{status:400});
  const result=await getPool().query(
   "SELECT id,company_name,contact_email,placement,message,status,created_at,reviewed_at FROM ad_inquiries WHERE ($1::text IS NULL OR status=$1) ORDER BY created_at DESC LIMIT 100",
   [status]
  );
  return NextResponse.json({inquiries:result.rows});
 } catch { return NextResponse.json({error:"Service temporarily unavailable"},{status:503}); }
}

export async function PATCH(request: NextRequest) {
 if (!(await hasAdminAccess())) return NextResponse.json({error:"Unauthorized"},{status:401});
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user?.id) return NextResponse.json({error:"Unauthorized"},{status:401});
 const body=await request.json().catch(()=>null);
 // The production ad_inquiries.id column is BIGINT (not UUID).
 if(!body || (typeof body.id!=="string" && typeof body.id!=="number") || !/^\d{1,18}$/.test(String(body.id)) || !Number.isSafeInteger(Number(body.id)) || Number(body.id)<=0 || !["approved","rejected"].includes(body.status)) {
  return NextResponse.json({error:"Invalid review request"},{status:400});
 }
 const client=await getPool().connect();
 try {
  await client.query("BEGIN");
  const updated=await client.query(
   "UPDATE ad_inquiries SET status=$1,reviewed_at=NOW() WHERE id=$2 AND status='pending' RETURNING id,status",
   [body.status,body.id]
  );
  if(!updated.rowCount) {
   await client.query("ROLLBACK");
   return NextResponse.json({error:"Inquiry not found or already reviewed"},{status:409});
  }
  await client.query(
   "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",
   [session.user.id,"ad_inquiry.reviewed",String(body.id),JSON.stringify({status:body.status})]
  );
  await client.query("COMMIT");
  return NextResponse.json({ok:true,inquiry:updated.rows[0]});
 } catch {
  await client.query("ROLLBACK").catch(()=>undefined);
  return NextResponse.json({error:"Service temporarily unavailable"},{status:503});
 } finally { client.release(); }
}
