import {NextRequest,NextResponse} from "next/server";
import {headers} from "next/headers";
import {auth} from "@/lib/auth";
import {getPool} from "@/lib/db";
import {adInquirySchema} from "@/lib/validation";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 const session=await auth.api.getSession({headers:await headers()});
 if(!session)return NextResponse.json({error:"Authentication required"},{status:401});
 const size=Number(req.headers.get("content-length")||0);
 if(size>12000)return NextResponse.json({error:"Request too large"},{status:413});
 const parsed=adInquirySchema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Please check the submitted fields."},{status:400});
 try{
  const{companyName,email,placement,message}=parsed.data;
  const db=getPool();
  const result=await db.query("INSERT INTO ad_inquiries(user_id,company_name,contact_email,placement,message) VALUES($1,$2,$3,$4,$5) RETURNING id",[session.user.id,companyName,email,placement,message]);
  await db.query("INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",[session.user.id,"ad_inquiry.created",String(result.rows[0].id),JSON.stringify({placement})]);
  return NextResponse.json({ok:true,id:result.rows[0].id},{status:201});
 }catch{return NextResponse.json({error:"Service temporarily unavailable."},{status:503});}
}
export async function GET(){return NextResponse.json({error:"Not found"},{status:404});}
