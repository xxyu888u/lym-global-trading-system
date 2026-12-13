import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const INTERVALS: Record<string, { interval: string; fidelity: number }> = {
  "1h": { interval: "1h", fidelity: 5 }, "1d": { interval: "1d", fidelity: 60 },
  "1w": { interval: "1w", fidelity: 360 }, "1m": { interval: "1m", fidelity: 1440 },
  "max": { interval: "max", fidelity: 1440 }
};
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const tokenId = request.nextUrl.searchParams.get("tokenId") || "";
  const range = request.nextUrl.searchParams.get("range") || "1d";
  const config = INTERVALS[range];
  if (!/^\d{10,}$/.test(tokenId) || !config) return NextResponse.json({ error: "Invalid market token or history range" }, { status: 400 });
  try {
    const url = new URL("https://clob.polymarket.com/prices-history");
    url.searchParams.set("market", tokenId); url.searchParams.set("interval", config.interval);
    url.searchParams.set("fidelity", String(config.fidelity));
    const response = await fetch(url, { next: { revalidate: 60 }, signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Polymarket CLOB returned " + response.status);
    const body = await response.json();
    if (!Array.isArray(body?.history)) throw new Error("Price history is incomplete");
    const history = body.history.map((point: any) => ({ time: Number(point.t), price: Number(point.p) }))
      .filter((point: { time: number; price: number }) => Number.isFinite(point.time) && Number.isFinite(point.price) && point.price >= 0 && point.price <= 1)
      .sort((a: { time: number }, b: { time: number }) => a.time - b.time);
    if (!history.length) throw new Error("No public price history for this outcome");
    return NextResponse.json({ source: "Polymarket CLOB price history", fetchedAt: Date.now(), history });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Price history unavailable" }, { status: 503 });
  }
}
