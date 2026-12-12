import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {headers} from "next/headers";
import {auth} from "@/lib/auth";
import {getPool} from "@/lib/db";
import {adInquirySchema} from "@/lib/validation";
export const runtime="nodejs";

export async function POST(req:NextRequest){
 const rawBody=await req.text().catch(()=>"");
 if(Buffer.byteLength(rawBody,"utf8")>12000)return NextResponse.json({error:"Request too large"},{status:413});
 let raw:unknown=null;
 try{raw=JSON.parse(rawBody)}catch{return NextResponse.json({error:"Please check the submitted fields."},{status:400})}
 if(!raw || typeof raw!=="object" || Array.isArray(raw))return NextResponse.json({error:"Please check the submitted fields."},{status:400});
 const data=raw as Record<string,unknown>;
 // Honeypot: silently accept bot submissions without storing them.
 if(typeof data.website==="string" && data.website.trim())return NextResponse.json({ok:true},{status:201});
 const parsed=adInquirySchema.safeParse(data);
 if(!parsed.success)return NextResponse.json({error:"Please check the submitted fields."},{status:400});
 const session=await auth.api.getSession({headers:await headers()}).catch(()=>null);
 const {companyName,email,placement,message}=parsed.data;
 const ip=(req.headers.get("x-real-ip")||"unknown").trim().slice(0,128);
 // Hash only the trusted edge IP so changing email addresses cannot bypass the hourly limit.
 const fingerprint=createHash("sha256").update(ip).digest("hex");
 const client=await getPool().connect();
 try{
  await client.query("BEGIN");
  const rate=await client.query(
   `INSERT INTO ad_submission_limits(fingerprint,window_started_at,submission_count,updated_at)
    VALUES($1,NOW(),1,NOW())
    ON CONFLICT(fingerprint) DO UPDATE SET
      submission_count=CASE WHEN ad_submission_limits.window_started_at < NOW()-INTERVAL '1 hour' THEN 1 ELSE ad_submission_limits.submission_count+1 END,
      window_started_at=CASE WHEN ad_submission_limits.window_started_at < NOW()-INTERVAL '1 hour' THEN NOW() ELSE ad_submission_limits.window_started_at END,
      updated_at=NOW()
    RETURNING submission_count`,
   [fingerprint]
  );
  if(Number(rate.rows[0]?.submission_count)>5){
   await client.query("ROLLBACK");
   return NextResponse.json({error:"提交次数过多，请一小时后再试。"} ,{status:429,headers:{"Retry-After":"3600"}});
  }
  const result=await client.query(
   "INSERT INTO ad_inquiries(user_id,company_name,contact_email,placement,message) VALUES($1,$2,$3,$4,$5) RETURNING id",
   [session?.user?.id??null,companyName,email,placement,message]
  );
  await client.query(
   "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata,actor_type) VALUES($1,$2,$3,$4,$5)",
   [session?.user?.id??null,"ad_inquiry.created",String(result.rows[0].id),JSON.stringify({placement}),session?.user?.id?"user":"anonymous"]
  );
  await client.query("COMMIT");
  return NextResponse.json({ok:true,id:result.rows[0].id},{status:201});
 }catch{
  await client.query("ROLLBACK").catch(()=>undefined);
  return NextResponse.json({error:"Service temporarily unavailable."},{status:503});
 }finally{client.release();}
}
export async function GET(){return NextResponse.json({error:"Not found"},{status:404});}
