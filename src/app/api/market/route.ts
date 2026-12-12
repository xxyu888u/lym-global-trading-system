import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT"]);
// Public spot market-data hosts. Keep each snapshot on one host to avoid mixed-source data.
const PROVIDERS = [
  "https://data-api.binance.vision",
  "https://api.binance.com",
  "https://api1.binance.com",
  "https://api2.binance.com"
];

async function readJson(base: string, path: string) {
  const response = await fetch(base + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(6500),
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
      !Array.isArray(depth?.bids) || !Array.isArray(depth?.asks) ||
      !Number.isFinite(Number(serverTime?.serverTime))) {
    throw new Error("Provider returned an incomplete market snapshot");
  }
  const numericPrice = Number(ticker.lastPrice);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    throw new Error("Provider returned an invalid market price");
  }
  return {
    source: "Binance Spot public market data",
    provider: new URL(base).hostname,
    symbol,
    fetchedAt: Date.now(),
    exchangeTime: Number(serverTime.serverTime),
    ticker: {
      price: numericPrice,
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
  };
}

export async function GET(request: NextRequest) {
  const symbol = (request.nextUrl.searchParams.get("symbol") || "BTCUSDT").toUpperCase();
  if (!ALLOWED.has(symbol)) return NextResponse.json({ error: "Unsupported market symbol" }, { status: 400 });
  try {
    const snapshot = await Promise.any(PROVIDERS.map((provider) => readSnapshot(provider, symbol)));
    return NextResponse.json(snapshot, {
      headers: { "Cache-Control": "no-store, max-age=0, must-revalidate" }
    });
  } catch {
    return NextResponse.json(
      { error: "所有实时行情源均不可用或返回不完整数据；已停止分析，不提供模拟或缓存行情。" },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
