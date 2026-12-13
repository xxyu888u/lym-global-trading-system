import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
export const runtime = "nodejs";
export const revalidate = 30;
function parseArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}
function normalize(item: any) {
  if (!item || typeof item.question !== "string" || typeof item.conditionId !== "string") return null;
  const outcomes = parseArray(item.outcomes).map(String);
  const prices = parseArray(item.outcomePrices).map(Number);
  const tokenIds = parseArray(item.clobTokenIds).map(String);
  if (outcomes.length < 2 || prices.length !== outcomes.length || tokenIds.length !== outcomes.length ||
      prices.some(p => !Number.isFinite(p) || p < 0 || p > 1) || tokenIds.some(id => !/^\d{10,}$/.test(id))) return null;
  return {
    id: String(item.id ?? item.conditionId), question: item.question,
    slug: typeof item.slug === "string" ? item.slug : "", conditionId: item.conditionId,
    outcomes, prices, tokenIds, volume24hr: Number(item.volume24hr ?? item.volume24hrClob ?? 0),
    liquidity: Number(item.liquidityNum ?? item.liquidity ?? 0), updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : null,
    acceptingOrders: item.acceptingOrders === true, active: item.active === true, closed: item.closed === true
  };
}
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const query = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 160);
  try {
    let raw: any;
    if (query) {
      const url = new URL("https://gamma-api.polymarket.com/public-search");
      url.searchParams.set("q", query); url.searchParams.set("limit_per_type", "30");
      url.searchParams.set("keep_closed_markets", "0"); url.searchParams.set("search_profiles", "false");
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(9000), headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Polymarket search returned " + response.status);
      const body = await response.json();
      const direct = Array.isArray(body?.markets) ? body.markets : [];
      const nested = Array.isArray(body?.events) ? body.events.flatMap((event: any) => Array.isArray(event?.markets) ? event.markets : []) : [];
      raw = [...direct, ...nested];
    } else {
      const response = await fetch("https://gamma-api.polymarket.com/markets?active=true&closed=false&archived=false&order=volume24hr&ascending=false&limit=100", {
        next: { revalidate: 30 }, signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error("Polymarket Gamma returned " + response.status);
      raw = await response.json();
    }
    if (!Array.isArray(raw)) throw new Error("Unexpected market payload");
    const markets = raw.map(normalize).filter(Boolean);
    return NextResponse.json({ source: query ? "Polymarket Gamma public-search" : "Polymarket Gamma API", fetchedAt: Date.now(), markets });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Polymarket market feed unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
