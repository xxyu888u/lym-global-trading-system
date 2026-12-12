import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { hasAdminAccess } from "@/lib/admin-auth";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = getPool();
    const [members, ads, revenue] = await Promise.all([
      db.query("SELECT status,COUNT(*)::int AS count FROM member_profiles GROUP BY status"),
      db.query("SELECT status,COUNT(*)::int AS count FROM ad_inquiries GROUP BY status"),
      db.query("SELECT currency,status,COUNT(*)::int AS entries,COALESCE(SUM(amount_minor),0)::text AS amount_minor FROM revenue_entries GROUP BY currency,status ORDER BY currency,status")
    ]);
    return NextResponse.json({
      members: members.rows,
      advertisingInquiries: ads.rows,
      revenueReportingOnly: revenue.rows,
      note: "Revenue figures are reporting records only, not balances, payment confirmations, or withdrawable funds."
    });
  } catch {
    return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 });
  }
}
