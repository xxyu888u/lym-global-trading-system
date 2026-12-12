import {NextRequest,NextResponse} from "next/server";
import {getPool} from "@/lib/db";
import {adInquirySchema} from "@/lib/validation";
export const runtime="nodejs";
export async function POST(req:NextRequest){const size=Number(req.headers.get("content-length")||0);if(size>12000)return NextResponse.json({error:"Request too large"},{status:413});const parsed=adInquirySchema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"Please check the submitted fields."},{status:400});try{const{companyName,email,placement,message}=parsed.data;const db=getPool();const result=await db.query("INSERT INTO ad_inquiries(company_name,contact_email,placement,message) VALUES($1,$2,$3,$4) RETURNING id",[companyName,email,placement,message]);await db.query("INSERT INTO audit_events(event_type,subject_id,metadata) VALUES($1,$2,$3)",["ad_inquiry.created",result.rows[0].id,JSON.stringify({placement})]);return NextResponse.json({ok:true,id:result.rows[0].id},{status:201});}catch{return NextResponse.json({error:"Service temporarily unavailable."},{status:503});}}
export async function GET(){return NextResponse.json({error:"Not found"},{status:404});}
