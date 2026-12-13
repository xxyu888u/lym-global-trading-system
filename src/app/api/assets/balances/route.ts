import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  try {
    const result = await getPool().query(
      `SELECT b.asset_code,b.asset_scale,b.balance_minor::text,
              c.is_frozen AS assets_frozen,c.version AS control_version
         FROM user_asset_balances b
         JOIN user_asset_controls c ON c.user_id=b.user_id
        WHERE b.user_id=$1
        ORDER BY b.asset_code`,
      [session.user.id]
    );
    return NextResponse.json({ balances: result.rows, ledgerMode: "double-entry", liveTradingEnabled: false });
  } catch {
    return NextResponse.json({ error: "资产余额暂时不可用。" }, { status: 503 });
  }
}
