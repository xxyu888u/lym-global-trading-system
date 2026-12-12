import {NextRequest,NextResponse} from "next/server";
import {headers} from "next/headers";
import {auth} from "@/lib/auth";
import {getPool} from "@/lib/db";
import {adInquirySchema} from "@/lib/validation";
export const runtime="nodejs";

export async function POST(req:NextRequest){
 const size=Number(req.headers.get("content-length")||0);
 if(size>12000)return NextResponse.json({error:"Request too large"},{status:413});
 const raw=await req.json().catch(()=>null);
 if(!raw || typeof raw!=="object")return NextResponse.json({error:"Please check the submitted fields."},{status:400});
 // Honeypot: silently accept bot submissions without storing them.
 if(typeof raw.website==="string" && raw.website.trim())return NextResponse.json({ok:true},{status:201});
 const parsed=adInquirySchema.safeParse(raw);
 if(!parsed.success)return NextResponse.json({error:"Please check the submitted fields."},{status:400});
 const session=await auth.api.getSession({headers:await headers()}).catch(()=>null);
 try{
  const{companyName,email,placement,message}=parsed.data;
  const db=getPool();
  const result=await db.query(
   "INSERT INTO ad_inquiries(user_id,company_name,contact_email,placement,message) VALUES($1,$2,$3,$4,$5) RETURNING id",
   [session?.user?.id??null,companyName,email,placement,message]
  );
  await db.query(
   "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata,actor_type) VALUES($1,$2,$3,$4,$5)",
   [session?.user?.id??null,"ad_inquiry.created",String(result.rows[0].id),JSON.stringify({placement}),session?.user?.id?"user":"anonymous"]
  );
  return NextResponse.json({ok:true,id:result.rows[0].id},{status:201});
 }catch{return NextResponse.json({error:"Service temporarily unavailable."},{status:503});}
}
export async function GET(){return NextResponse.json({error:"Not found"},{status:404});}
