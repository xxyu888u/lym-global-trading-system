import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasAdminAccess } from "@/lib/admin-auth";
export const runtime = "nodejs";

function validInquiryId(value: unknown): value is string | number {
  return (typeof value === "string" || typeof value === "number") &&
    /^\d{1,18}$/.test(String(value)) &&
    Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

export async function GET(request: NextRequest) {
  if (!(await hasAdminAccess())) return NextResponse.json({error:"Unauthorized"},{status:401});
  try {
    const status=request.nextUrl.searchParams.get("status");
    if(status && !["pending","approved","rejected","closed"].includes(status)) return NextResponse.json({error:"Invalid status"},{status:400});
    const result=await getPool().query(
      `SELECT a.id,a.company_name,a.contact_email,a.placement,a.message,a.status,a.created_at,a.reviewed_at,
        COALESCE(p.stage,'new') AS pipeline_stage,p.quote_amount_minor,p.quote_currency,
        p.internal_notes,p.next_follow_up_at,p.updated_at AS pipeline_updated_at
       FROM ad_inquiries a
       LEFT JOIN ad_sales_pipeline p ON p.ad_inquiry_id=a.id
       WHERE ($1::text IS NULL OR a.status=$1)
       ORDER BY a.created_at DESC LIMIT 100`,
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
  if(!body || !validInquiryId(body.id)) return NextResponse.json({error:"Invalid inquiry ID"},{status:400});

  if (["new","contacted","quoted","won","lost"].includes(body.stage)) {
    let quoteAmount: number | null = null;
    if (body.quoteAmountMinor !== undefined && body.quoteAmountMinor !== null) {
      const raw=String(body.quoteAmountMinor);
      if(!/^\d{1,15}$/.test(raw) || !Number.isSafeInteger(Number(raw))) return NextResponse.json({error:"Invalid quote amount"},{status:400});
      quoteAmount=Number(raw);
    }
    if(body.stage==="quoted" && quoteAmount===null) return NextResponse.json({error:"报价阶段必须填写报价金额（最小货币单位）"},{status:400});
    const currency=typeof body.quoteCurrency==="string"?body.quoteCurrency.toUpperCase():"USD";
    if(!/^[A-Z]{3}$/.test(currency)) return NextResponse.json({error:"Invalid quote currency"},{status:400});
    const notes=body.internalNotes===undefined?null:body.internalNotes;
    if(notes!==null && (typeof notes!=="string" || notes.length>2000)) return NextResponse.json({error:"Invalid internal notes"},{status:400});
    let followUp: string | null=null;
    if(body.nextFollowUpAt!==undefined && body.nextFollowUpAt!==null) {
      if(typeof body.nextFollowUpAt!=="string" || !Number.isFinite(Date.parse(body.nextFollowUpAt))) return NextResponse.json({error:"Invalid follow-up date"},{status:400});
      followUp=new Date(body.nextFollowUpAt).toISOString();
    }
    const client=await getPool().connect();
    try {
      await client.query("BEGIN");
      const exists=await client.query("SELECT id FROM ad_inquiries WHERE id=$1 FOR UPDATE",[body.id]);
      if(!exists.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({error:"Inquiry not found"},{status:404}); }
      const updated=await client.query(
        `INSERT INTO ad_sales_pipeline(ad_inquiry_id,stage,quote_amount_minor,quote_currency,internal_notes,next_follow_up_at,updated_by)
         VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT(ad_inquiry_id) DO UPDATE SET
           stage=EXCLUDED.stage,
           quote_amount_minor=COALESCE(EXCLUDED.quote_amount_minor,ad_sales_pipeline.quote_amount_minor),
           quote_currency=CASE WHEN EXCLUDED.quote_amount_minor IS NULL THEN ad_sales_pipeline.quote_currency ELSE EXCLUDED.quote_currency END,
           internal_notes=COALESCE(EXCLUDED.internal_notes,ad_sales_pipeline.internal_notes),
           next_follow_up_at=COALESCE(EXCLUDED.next_follow_up_at,ad_sales_pipeline.next_follow_up_at),
           updated_by=EXCLUDED.updated_by,updated_at=NOW()
         RETURNING ad_inquiry_id,stage,quote_amount_minor,quote_currency,next_follow_up_at`,
        [body.id,body.stage,quoteAmount,currency,notes,followUp,session.user.id]
      );
      await client.query(
        "INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata) VALUES($1,$2,$3,$4)",
        [session.user.id,"ad_pipeline.updated",String(body.id),JSON.stringify({stage:body.stage,quote_amount_minor:quoteAmount,quote_currency:currency,commercial_won_is_not_payment:body.stage==="won"})]
      );
      await client.query("COMMIT");
      return NextResponse.json({ok:true,pipeline:updated.rows[0],note:body.stage==="won"?"商务成交状态不代表已付款，不会自动计入收入。":undefined});
    } catch {
      await client.query("ROLLBACK").catch(()=>undefined);
      return NextResponse.json({error:"Service temporarily unavailable"},{status:503});
    } finally { client.release(); }
  }

  if(!["approved","rejected"].includes(body.status)) return NextResponse.json({error:"Invalid review request"},{status:400});
  const client=await getPool().connect();
  try {
    await client.query("BEGIN");
    const updated=await client.query(
      "UPDATE ad_inquiries SET status=$1,reviewed_at=NOW(),updated_at=NOW() WHERE id=$2 AND status='pending' RETURNING id,status",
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
