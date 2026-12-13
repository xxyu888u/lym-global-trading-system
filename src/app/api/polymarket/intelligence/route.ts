import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const conditionId = request.nextUrl.searchParams.get("conditionId") || "";
  if (!/^0x[a-fA-F0-9]{64}$/.test(conditionId)) return NextResponse.json({ error: "Invalid market condition ID" }, { status: 400 });
  const tradesUrl = new URL("https://data-api.polymarket.com/trades");
  tradesUrl.searchParams.set("limit", "100"); tradesUrl.searchParams.set("takerOnly", "false"); tradesUrl.searchParams.set("market", conditionId);
  const holdersUrl = new URL("https://data-api.polymarket.com/holders");
  holdersUrl.searchParams.set("market", conditionId); holdersUrl.searchParams.set("limit", "20");
  const [tradesResult, holdersResult] = await Promise.allSettled([
    fetch(tradesUrl, { next: { revalidate: 30 }, signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } }),
    fetch(holdersUrl, { cache: "no-store", signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } })
  ]);
  let trades: unknown[] | null = null, holders: unknown[] | null = null;
  let tradesError: string | null = null, holdersError: string | null = null;
  if (tradesResult.status === "fulfilled" && tradesResult.value.ok) {
    const body = await tradesResult.value.json(); trades = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : null;
  } else tradesError = tradesResult.status === "rejected" ? "Public trades source unavailable" : "Public trades source returned " + tradesResult.value.status;
  if (holdersResult.status === "fulfilled" && holdersResult.value.ok) {
    const body = await holdersResult.value.json(); holders = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : null;
  } else holdersError = holdersResult.status === "rejected" ? "Public holders source unavailable" : "Public holders source returned " + holdersResult.value.status;
  if (trades === null && holders === null) return NextResponse.json({ error: "公开成交与持仓数据源均不可用；已停止展示相关数据。", tradesError, holdersError }, { status: 503 });
  return NextResponse.json({
    source: "Polymarket public Data API", fetchedAt: Date.now(), trades, holders, tradesError, holdersError,
    scope: "仅展示该市场 Data API 最近一页公开记录，不保证覆盖全部成交或即时捕获。"
  });
}
