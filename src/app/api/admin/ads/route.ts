import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { hasAdminAccess } from "@/lib/admin-auth";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const status = request.nextUrl.searchParams.get("status");
    const allowed = ["pending", "approved", "rejected"];
    if (status && !allowed.includes(status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    const result = await getPool().query(
      "SELECT id,company_name,contact_email,placement,message,status,created_at,reviewed_at FROM ad_inquiries WHERE ($1::text IS NULL OR status=$1) ORDER BY created_at DESC LIMIT 100",
      [status]
    );
    return NextResponse.json({ inquiries: result.rows });
  } catch {
    return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id) || !["approved", "rejected"].includes(body.status)) {
    return NextResponse.json({ error: "Invalid review request" }, { status: 400 });
  }
  const db = getPool();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      "UPDATE ad_inquiries SET status=$1,reviewed_at=NOW() WHERE id=$2 AND status='pending' RETURNING id,status",
      [body.status, body.id]
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Inquiry not found or already reviewed" }, { status: 409 });
    }
    await client.query(
      "INSERT INTO audit_events(event_type,subject_id,metadata) VALUES($1,$2,$3)",
      ["ad_inquiry.reviewed", body.id, JSON.stringify({ status: body.status })]
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, inquiry: updated.rows[0] });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 });
  } finally {
    client.release();
  }
}
