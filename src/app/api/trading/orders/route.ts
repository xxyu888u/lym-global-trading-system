import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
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

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  try {
    const result = await getPool().query(
      `SELECT o.id,o.client_order_id,o.side,o.order_type,o.quantity::text,o.limit_price::text,
              o.status,o.time_in_force,o.created_at,o.updated_at,i.instrument_code,
              COALESCE(jsonb_agg(jsonb_build_object(
                'id',m.id,'price',m.price::text,'quantity',m.quantity::text,
                'quoteNotional',m.quote_notional::text,'feeAmount',m.fee_amount::text,
                'executedAt',m.executed_at
              )) FILTER (WHERE m.id IS NOT NULL),'[]'::jsonb) AS fills
         FROM trade_orders o
         JOIN trade_instruments i ON i.id=o.instrument_id
         LEFT JOIN trade_matches m ON m.maker_order_id=o.id OR m.taker_order_id=o.id
        WHERE o.user_id=$1
        GROUP BY o.id,i.instrument_code
        ORDER BY o.created_at DESC
        LIMIT 100`,
      [session.user.id]
    );
    return NextResponse.json({ orders:result.rows, executionMode:"paper" });
  } catch {
    return NextResponse.json({ error:"订单查询服务暂时不可用。" },{status:503});
  }
}

export async function DELETE(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error:"请先登录。" },{status:401});
  const raw=await request.text();
  if(raw.length>2048) return NextResponse.json({error:"请求体过大。"},{status:413});
  let body:unknown;
  try {body=JSON.parse(raw);} catch {return NextResponse.json({error:"请求格式无效。"},{status:400});}
  if(!body || typeof body!=="object" || typeof (body as Record<string,unknown>).orderId!=="string" ||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test((body as Record<string,string>).orderId)) {
    return NextResponse.json({error:"订单编号无效。"},{status:400});
  }
  const client=await getPool().connect();
  try {
    await client.query("BEGIN");
    const selected=await client.query(
      "SELECT id,status FROM trade_orders WHERE id=$1 AND user_id=$2 FOR UPDATE",
      [(body as Record<string,string>).orderId,session.user.id]);
    if(!selected.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"订单不存在。"},{status:404});}
    if(!["accepted","partially_filled"].includes(selected.rows[0].status)){
      await client.query("ROLLBACK");
      return NextResponse.json({error:"该订单当前状态不可撤销。"},{status:409});
    }
    const updated=await client.query(
      "UPDATE trade_orders SET status='canceled',updated_at=now() WHERE id=$1 RETURNING id,status",
      [selected.rows[0].id]);
    await client.query("COMMIT");
    return NextResponse.json({ok:true,order:updated.rows[0],executionMode:"paper",note:"未成交剩余数量已撤销；既有模拟成交记录保留。"});
  } catch {
    await client.query("ROLLBACK").catch(()=>undefined);
    return NextResponse.json({error:"订单撤销服务暂时不可用。"},{status:503});
  } finally {client.release();}
}
