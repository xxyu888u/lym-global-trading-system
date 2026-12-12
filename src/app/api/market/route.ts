import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT"]);
const BASE = "https://api.binance.com";

async function readJson(url: string) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Market data provider returned " + response.status);
  return response.json();
}

export async function GET(request: NextRequest) {
  const symbol = (request.nextUrl.searchParams.get("symbol") || "BTCUSDT").toUpperCase();
  if (!ALLOWED.has(symbol)) return NextResponse.json({ error: "Unsupported market symbol" }, { status: 400 });
  try {
    const [ticker, candles, depth, serverTime] = await Promise.all([
      readJson(`${BASE}/api/v3/ticker/24hr?symbol=${symbol}`),
      readJson(`${BASE}/api/v3/klines?symbol=${symbol}&interval=1m&limit=120`),
      readJson(`${BASE}/api/v3/depth?symbol=${symbol}&limit=20`),
      readJson(`${BASE}/api/v3/time`)
    ]);
    const fetchedAt = Date.now();
    return NextResponse.json({
      source: "Binance Spot public market data",
      symbol,
      fetchedAt,
      exchangeTime: serverTime.serverTime,
      ticker: {
        price: Number(ticker.lastPrice),
        changePercent: Number(ticker.priceChangePercent),
        high: Number(ticker.highPrice),
        low: Number(ticker.lowPrice),
        volume: Number(ticker.volume),
        quoteVolume: Number(ticker.quoteVolume),
        trades: Number(ticker.count)
      },
      candles: candles.map((k: (string | number)[]) => ({
        time: Number(k[0]), open: Number(k[1]), high: Number(k[2]),
        low: Number(k[3]), close: Number(k[4]), volume: Number(k[5])
      })),
      orderBook: {
        bids: depth.bids.map((x: string[]) => [Number(x[0]), Number(x[1])]),
        asks: depth.asks.map((x: string[]) => [Number(x[0]), Number(x[1])])
      }
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "实时行情源暂不可用；为避免误导，本次不返回模拟或缓存行情。" }, { status: 503 });
  }
}
