import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  const rawLimit = Number(request.nextUrl.searchParams.get("limit") || "50");
  const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(rawLimit, 100)) : 50;
  try {
    const result = await getPool().query(
      `SELECT t.id AS transaction_id,t.transaction_type,t.external_reference,
              t.created_at,e.amount_minor::text,a.asset_code,d.asset_scale
         FROM asset_ledger_entries e
         JOIN asset_accounts a ON a.id=e.account_id
         JOIN asset_definitions d ON d.asset_code=a.asset_code
         JOIN asset_transactions t ON t.id=e.transaction_id
        WHERE a.account_kind='user' AND a.owner_user_id=$1
        ORDER BY t.created_at DESC,e.id DESC
        LIMIT $2`,
      [session.user.id,limit]
    );
    return NextResponse.json({ entries: result.rows });
  } catch {
    return NextResponse.json({ error: "资产流水暂时不可用。" }, { status: 503 });
  }
}
