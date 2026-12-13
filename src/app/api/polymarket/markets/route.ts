import { NextResponse } from "next/server";
export const runtime = "nodejs";
export const revalidate = 30;
function parseArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}
export async function GET() {
  try {
    const response = await fetch("https://gamma-api.polymarket.com/markets?active=true&closed=false&archived=false&order=volume24hr&ascending=false&limit=100", {
      next: { revalidate: 30 }, signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error("Polymarket Gamma returned " + response.status);
    const raw: unknown = await response.json();
    if (!Array.isArray(raw)) throw new Error("Unexpected market payload");
    const markets = raw.flatMap((item: any) => {
      if (!item || typeof item.question !== "string" || typeof item.conditionId !== "string") return [];
      const outcomes = parseArray(item.outcomes).map(String);
      const prices = parseArray(item.outcomePrices).map(Number);
      const tokenIds = parseArray(item.clobTokenIds).map(String);
      if (outcomes.length < 2 || prices.length !== outcomes.length || tokenIds.length !== outcomes.length ||
          prices.some(p => !Number.isFinite(p) || p < 0 || p > 1) || tokenIds.some(id => !/^\d{10,}$/.test(id))) return [];
      return [{
        id: String(item.id ?? item.conditionId), question: item.question,
        slug: typeof item.slug === "string" ? item.slug : "", conditionId: item.conditionId,
        outcomes, prices, tokenIds, volume24hr: Number(item.volume24hr ?? item.volume24hrClob ?? 0),
        liquidity: Number(item.liquidityNum ?? item.liquidity ?? 0),
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : null,
        acceptingOrders: item.acceptingOrders === true, active: item.active === true, closed: item.closed === true
      }];
    });
    return NextResponse.json({ source: "Polymarket Gamma API", fetchedAt: Date.now(), markets });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Polymarket market feed unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
