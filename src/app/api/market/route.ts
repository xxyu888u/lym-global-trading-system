import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT"]);
// Try providers in order; do not fan out requests to every exchange host.
const PROVIDERS = [
  "https://data-api.binance.vision",
  "https://api.binance.com",
  "https://api1.binance.com",
  "https://api2.binance.com"
];

async function readJson(base: string, path: string) {
  const response = await fetch(base + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(3500),
    headers: { "Accept": "application/json" }
  });
  if (!response.ok) throw new Error("Provider returned " + response.status);
  return response.json();
}

async function readSnapshot(base: string, symbol: string) {
  const [ticker, candles, depth, serverTime] = await Promise.all([
    readJson(base, `/api/v3/ticker/24hr?symbol=${symbol}`),
    readJson(base, `/api/v3/klines?symbol=${symbol}&interval=1m&limit=120`),
    readJson(base, `/api/v3/depth?symbol=${symbol}&limit=20`),
    readJson(base, "/api/v3/time")
  ]);
  if (!ticker?.lastPrice || !Array.isArray(candles) || candles.length < 30 ||
      !Array.isArray(depth?.bids) || depth.bids.length < 1 ||
      !Array.isArray(depth?.asks) || depth.asks.length < 1 ||
      !Number.isFinite(Number(serverTime?.serverTime))) {
    throw new Error("Provider returned an incomplete market snapshot");
  }
  const price=Number(ticker.lastPrice);
  const changePercent=Number(ticker.priceChangePercent);
  const high=Number(ticker.highPrice);
  const low=Number(ticker.lowPrice);
  const volume=Number(ticker.volume);
  const quoteVolume=Number(ticker.quoteVolume);
  const trades=Number(ticker.count);
  if (![price,changePercent,high,low,volume,quoteVolume,trades].every(Number.isFinite) ||
      price<=0 || low<=0 || high<low || volume<0 || quoteVolume<0 || trades<0) {
    throw new Error("Provider returned invalid ticker values");
  }
  const normalizedCandles=candles.map((k: (string | number)[]) => ({
    time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),
    close:Number(k[4]),volume:Number(k[5])
  }));
  if (normalizedCandles.some((k: {time:number;open:number;high:number;low:number;close:number;volume:number}) =>
    ![k.time,k.open,k.high,k.low,k.close,k.volume].every(Number.isFinite) ||
    k.open<=0 || k.high<=0 || k.low<=0 || k.close<=0 || k.high<k.low || k.volume<0
  )) throw new Error("Provider returned invalid candle values");
  const normalizeBook=(levels:string[][])=>levels.map(x=>[Number(x[0]),Number(x[1])]);
  const bids=normalizeBook(depth.bids);
  const asks=normalizeBook(depth.asks);
  if ([...bids,...asks].some(x=>!Number.isFinite(x[0])||!Number.isFinite(x[1])||x[0]<=0||x[1]<0)) {
    throw new Error("Provider returned invalid order book values");
  }
  return {
    source: "Binance Spot public market data",
    provider: new URL(base).hostname,
    symbol,
    fetchedAt: Date.now(),
    exchangeTime: Number(serverTime.serverTime),
    ticker: { price, changePercent, high, low, volume, quoteVolume, trades },
    candles: normalizedCandles,
    orderBook: { bids, asks }
  };
}

export async function GET(request: NextRequest) {
  const symbol = (request.nextUrl.searchParams.get("symbol") || "BTCUSDT").toUpperCase();
  if (!ALLOWED.has(symbol)) return NextResponse.json({ error: "Unsupported market symbol" }, { status: 400 });
  for (const provider of PROVIDERS) {
    try {
      const snapshot=await readSnapshot(provider,symbol);
      return NextResponse.json(snapshot, {
        headers: { "Cache-Control": "no-store, max-age=0, must-revalidate" }
      });
    } catch {
      // Finite fallback only. If every source fails, stop and return no simulated data.
    }
  }
  return NextResponse.json(
    { error: "所有实时行情源均不可用或返回不完整数据；已停止分析，不提供模拟或缓存行情。" },
    { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
