import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { submitPaperLimitOrder } from "@/lib/trading/paper-execution";

export const runtime = "nodejs";

const decimal = z.string().regex(/^(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,18})?$/).refine((value) => /[1-9]/.test(value), "必须大于零");
const orderSchema = z.object({
  instrument: z.string().min(2).max(80),
  side: z.enum(["buy", "sell"]),
  quantity: decimal,
  limitPrice: decimal,
  clientOrderId: z.string().min(1).max(128),
  idempotencyKey: z.string().min(12).max(160),
  timeInForce: z.enum(["GTC", "IOC", "FOK"]).default("GTC"),
}).strict();

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "请先登录。" }, { status: 401 });

  const rawBody = await request.text();
  if (rawBody.length > 8192) return NextResponse.json({ error: "订单请求体过大。" }, { status: 413 });
  let body: unknown = null;
  try { body = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "请求格式必须为有效 JSON。" }, { status: 400 }); }
  const parsed = orderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "订单参数无效。", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const result = await submitPaperLimitOrder(session.user.id, parsed.data);
    return NextResponse.json({
      ok: true,
      ...result,
      notice: "这是内部模拟撮合，不涉及真实资金、充值、提现、托管或结算。",
    }, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "PAPER_ORDER_FAILED";
    const messages: Record<string, string> = {
      ACCOUNT_NOT_ELIGIBLE: "当前账号无权使用模拟交易。",
      PAPER_ACCOUNT_DISABLED: "模拟交易账户未启用。",
      LIVE_TRADING_MUST_REMAIN_DISABLED: "真实交易保持关闭。",
      IDEMPOTENCY_KEY_CONFLICT: "订单幂等键已被其他账号使用。",
      INSTRUMENT_NOT_ACTIVE: "交易品种当前不可交易。",
    };
    const status = code === "ACCOUNT_NOT_ELIGIBLE" ? 403
      : code === "INSTRUMENT_NOT_ACTIVE" ? 409
      : code === "PAPER_ACCOUNT_DISABLED" || code === "LIVE_TRADING_MUST_REMAIN_DISABLED" ? 409
      : code === "IDEMPOTENCY_KEY_CONFLICT" ? 409 : 503;
    return NextResponse.json({ error: messages[code] || "模拟撮合服务暂时不可用。", code }, { status });
  }
}
