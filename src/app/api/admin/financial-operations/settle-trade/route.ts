import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { hasSuperAdminAccess } from "@/lib/admin-auth";
import { consumeFounderApprovedFinancialOperation } from "@/lib/finance/approval";
import { getAssetScale, getSystemAssetAccount, getUserAssetAccount, postBalancedAssetTransaction, toMinorUnits } from "@/lib/finance/ledger";

export const runtime = "nodejs";

const schema = z.object({
  requestId: z.string().uuid(),
  expectedPayloadSha256: z.string().regex(/^[0-9a-f]{64}$/),
  executionReference: z.string().regex(/^[A-Za-z0-9:_-]{8,160}$/),
}).strict();

function normalizeDecimal(value: string): string {
  const [whole, fraction = ""] = value.split(".");
  const trimmed = fraction.replace(/0+$/, "");
  return trimmed ? whole + "." + trimmed : whole;
}

export async function POST(request: NextRequest) {
  if (!(await hasSuperAdminAccess())) return NextResponse.json({ error: "仅唯一创始人可以执行成交结算。" }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  const raw = await request.text();
  if (raw.length > 4096) return NextResponse.json({ error: "请求体过大。" }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "请求格式无效。" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "结算参数无效。", details: parsed.error.flatten() }, { status: 400 });

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const prior = await client.query(
      `SELECT s.id,s.trade_match_id,s.asset_transaction_id,t.external_reference
         FROM trade_settlement_executions s
         JOIN asset_transactions t ON t.id=s.asset_transaction_id
        WHERE s.approval_request_id=$1
        FOR UPDATE OF s`,
      [parsed.data.requestId]
    );
    if (prior.rowCount) {
      if (prior.rows[0].external_reference !== parsed.data.executionReference) throw new Error("TRADE_SETTLEMENT_REPLAY_MISMATCH");
      await client.query("COMMIT");
      return NextResponse.json({ ok:true,duplicate:true,settlementId:prior.rows[0].id,
        tradeMatchId:prior.rows[0].trade_match_id,assetTransactionId:prior.rows[0].asset_transaction_id });
    }
    const approved = await consumeFounderApprovedFinancialOperation(client, {
      requestId: parsed.data.requestId,
      executionReference: parsed.data.executionReference,
      expectedPayloadSha256: parsed.data.expectedPayloadSha256,
      actingFounderUserId: session.user.id,
    });
    if (approved.operation_type !== "settlement") throw new Error("APPROVAL_NOT_SETTLEMENT");
    const payload = approved.operation_payload as Record<string, unknown>;
    const matchId = typeof payload.tradeMatchId === "string" ? payload.tradeMatchId : "";
    const feePayer = payload.feePayer === "buyer" || payload.feePayer === "seller" ? payload.feePayer : null;
    if (!matchId || !feePayer) throw new Error("SETTLEMENT_APPROVAL_SCOPE_INVALID");

    const existing = await client.query(
      "SELECT id,approval_request_id,asset_transaction_id FROM trade_settlement_executions WHERE trade_match_id=$1 FOR UPDATE",
      [matchId]
    );
    if (existing.rowCount) {
      if (existing.rows[0].approval_request_id !== approved.id) throw new Error("TRADE_MATCH_ALREADY_SETTLED");
      await client.query("COMMIT");
      return NextResponse.json({ ok: true, duplicate: true, settlementId: existing.rows[0].id, assetTransactionId: existing.rows[0].asset_transaction_id });
    }

    const matchResult = await client.query(
      `SELECT m.id,m.execution_mode,m.price::text,m.quantity::text,m.quote_notional::text,
              m.fee_rate_bps,m.fee_amount::text,m.instrument_id,
              i.base_asset,i.quote_asset,i.status AS instrument_status,i.live_enabled,
              maker.user_id AS maker_user_id,maker.side AS maker_side,maker.execution_mode AS maker_mode,
              taker.user_id AS taker_user_id,taker.side AS taker_side,taker.execution_mode AS taker_mode
         FROM trade_matches m
         JOIN trade_instruments i ON i.id=m.instrument_id
         JOIN trade_orders maker ON maker.id=m.maker_order_id
         JOIN trade_orders taker ON taker.id=m.taker_order_id
        WHERE m.id=$1
        FOR SHARE OF m,i
        FOR UPDATE OF maker,taker`,
      [matchId]
    );
    if (!matchResult.rowCount) throw new Error("TRADE_MATCH_NOT_FOUND");
    const match = matchResult.rows[0];
    if (match.execution_mode !== "live" || match.maker_mode !== "live" || match.taker_mode !== "live") {
      throw new Error("PAPER_MATCH_CANNOT_MOVE_REAL_ASSETS");
    }
    const controls = await client.query(
      "SELECT live_execution_enabled,kill_switch_engaged FROM trade_system_controls WHERE singleton_id=1 FOR SHARE"
    );
    if (!controls.rowCount || !controls.rows[0].live_execution_enabled || controls.rows[0].kill_switch_engaged) {
      throw new Error("LIVE_TRADING_GATE_CLOSED");
    }
    if (match.instrument_status !== "active" || !match.live_enabled) throw new Error("INSTRUMENT_NOT_LIVE_ENABLED");

    const buyerUserId = match.maker_side === "buy" ? match.maker_user_id : match.taker_user_id;
    const sellerUserId = match.maker_side === "sell" ? match.maker_user_id : match.taker_user_id;
    const counterparties = await client.query(
      `SELECT u.id FROM "user" u JOIN member_profiles mp ON mp.id=u.id
        WHERE u.id=ANY($1::text[]) AND u.role='member' AND mp.role='member'
          AND u.status='active' AND mp.status='active'
        ORDER BY u.id FOR UPDATE OF u,mp`,
      [[buyerUserId,sellerUserId]]
    );
    if (counterparties.rowCount !== 2) throw new Error("TRADE_COUNTERPARTY_NOT_ELIGIBLE");
    const payerUserId = feePayer === "buyer" ? buyerUserId : sellerUserId;
    if (approved.subject_user_id !== payerUserId) throw new Error("SETTLEMENT_FEE_PAYER_MISMATCH");
    if (normalizeDecimal(approved.amount) !== normalizeDecimal(match.quote_notional)) throw new Error("SETTLEMENT_NOTIONAL_MISMATCH");
    if (Number(match.fee_rate_bps) !== 100) throw new Error("SETTLEMENT_FEE_RATE_MISMATCH");

    const baseScale = await getAssetScale(client, match.base_asset);
    const quoteScale = await getAssetScale(client, match.quote_asset);
    const baseMinor = toMinorUnits(match.quantity, baseScale);
    const quoteMinor = toMinorUnits(match.quote_notional, quoteScale);
    const feeMinor = (quoteMinor * 100n + 9999n) / 10000n;
    if (feeMinor <= 0n || feeMinor >= quoteMinor) throw new Error("SETTLEMENT_FEE_OUT_OF_RANGE");

    const accountKeys=[
      {userId:buyerUserId,assetCode:match.base_asset},
      {userId:sellerUserId,assetCode:match.base_asset},
      {userId:buyerUserId,assetCode:match.quote_asset},
      {userId:sellerUserId,assetCode:match.quote_asset},
    ].sort((a,b)=>a.userId.localeCompare(b.userId)||a.assetCode.localeCompare(b.assetCode));
    const accountMap=new Map<string,string>();
    for(const key of accountKeys) {
      const mapKey=key.userId+":"+key.assetCode;
      if(!accountMap.has(mapKey)) accountMap.set(mapKey,await getUserAssetAccount(client,key.userId,key.assetCode));
    }
    const buyerBase=accountMap.get(buyerUserId+":"+match.base_asset)!;
    const sellerBase=accountMap.get(sellerUserId+":"+match.base_asset)!;
    const buyerQuote=accountMap.get(buyerUserId+":"+match.quote_asset)!;
    const sellerQuote=accountMap.get(sellerUserId+":"+match.quote_asset)!;
    const feeRevenue = await getSystemAssetAccount(client, "TRADE_FEE_REVENUE", match.quote_asset);

    const entries = [
      { accountId: sellerBase, amountMinor: -baseMinor },
      { accountId: buyerBase, amountMinor: baseMinor },
      { accountId: buyerQuote, amountMinor: -quoteMinor - (feePayer === "buyer" ? feeMinor : 0n) },
      { accountId: sellerQuote, amountMinor: quoteMinor - (feePayer === "seller" ? feeMinor : 0n) },
      { accountId: feeRevenue, amountMinor: feeMinor },
    ];
    const transactionId = await postBalancedAssetTransaction(client, {
      idempotencyKey: "trade-settlement:" + match.id,
      transactionType: "transfer",
      externalReference: parsed.data.executionReference,
      createdBy: session.user.id,
      metadata: {
        tradeMatchId: match.id, approvalRequestId: approved.id,
        feePayer, feeRateBps: 100, feeAmountMinor: feeMinor.toString(),
        baseAsset: match.base_asset, quoteAsset: match.quote_asset,
        externalRailExecuted: false,
      },
      entries,
    });

    const settlement = await client.query(
      `INSERT INTO trade_settlement_executions
        (trade_match_id,approval_request_id,asset_transaction_id,fee_payer,fee_rate_bps,fee_amount_minor,executed_by)
       VALUES($1,$2,$3,$4,100,$5::bigint,$6) RETURNING id`,
      [match.id,approved.id,transactionId,feePayer,feeMinor.toString(),session.user.id]
    );
    await client.query(
      `INSERT INTO audit_events(actor_user_id,event_type,subject_id,metadata)
       VALUES($1,'trade.settlement_posted',$2,$3::jsonb)`,
      [session.user.id,buyerUserId,JSON.stringify({
        settlementId:settlement.rows[0].id,tradeMatchId:match.id,assetTransactionId:transactionId,
        buyerUserId,sellerUserId,feePayer,feeRateBps:100,feeAmountMinor:feeMinor.toString(),
        approvalRequestId:approved.id,externalRailExecuted:false,
      })]
    );
    await client.query("COMMIT");
    return NextResponse.json({
      ok:true,duplicate:false,settlementId:settlement.rows[0].id,
      tradeMatchId:match.id,assetTransactionId:transactionId,
      buyerUserId,sellerUserId,feePayer,feeRateBps:100,feeAmountMinor:feeMinor.toString(),
      ledgerPosted:true,externalRailExecuted:false,
      note:"已原子写入买卖双方资产变动和1%服务费收入；不涉及外部银行或链上划款。",
    },{status:201});
  } catch (error) {
    await client.query("ROLLBACK").catch(()=>undefined);
    const code=error instanceof Error?error.message:"TRADE_SETTLEMENT_FAILED";
    const messages:Record<string,string>={
      APPROVAL_NOT_SETTLEMENT:"该审批不是成交结算审批。",
      SETTLEMENT_APPROVAL_SCOPE_INVALID:"结算审批缺少成交编号或服务费承担方。",
      TRADE_MATCH_NOT_FOUND:"成交记录不存在。",
      TRADE_MATCH_ALREADY_SETTLED:"该成交已结算，不能重复入账。",
      TRADE_SETTLEMENT_REPLAY_MISMATCH:"该审批已消费，但本次执行引用不一致。",
      PAPER_MATCH_CANNOT_MOVE_REAL_ASSETS:"模拟成交不能触发真实资产结算。",
      LIVE_TRADING_GATE_CLOSED:"真实交易安全开关未开放。",
      INSTRUMENT_NOT_LIVE_ENABLED:"该交易品种未获真实交易授权。",
      SETTLEMENT_FEE_PAYER_MISMATCH:"审批中的服务费承担方与成交双方不一致。",
      SETTLEMENT_NOTIONAL_MISMATCH:"审批金额与成交金额不一致。",
      SETTLEMENT_FEE_RATE_MISMATCH:"成交费率不符合1%政策。",
      SETTLEMENT_FEE_OUT_OF_RANGE:"服务费金额超出允许范围。",
      ASSETS_FROZEN:"成交方资产已冻结。",
      INSUFFICIENT_ASSET_BALANCE:"成交方可用余额不足。",
    };
    const status=code.includes("NOT_FOUND")?404:code.includes("MISMATCH")||code.includes("ALREADY")?409:code.includes("FOUNDER")||code.includes("APPROVER")?403:409;
    return NextResponse.json({error:messages[code]||"成交结算失败，账本事务已回滚。",code},{status});
  } finally { client.release(); }
}
