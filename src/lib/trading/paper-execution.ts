import { getPool } from "@/lib/db";

type PaperSide = "buy" | "sell";
type PaperTif = "GTC" | "IOC" | "FOK";

export type PaperOrderInput = {
  instrument: string;
  side: PaperSide;
  quantity: string;
  limitPrice: string;
  clientOrderId: string;
  idempotencyKey: string;
  timeInForce: PaperTif;
};

function toUnits(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 10n ** 18n + BigInt((fraction + "0".repeat(18)).slice(0, 18));
}

function fromUnits(value: bigint): string {
  const whole = value / 10n ** 18n;
  const fraction = (value % 10n ** 18n).toString().padStart(18, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
}

/**
 * Database-backed internal matching. This function is deliberately paper-only.
 * It requires the reviewed trade audit/matching migration to be applied first.
 * It does not debit balances, custody funds, settle assets, or send payments.
 */
export async function submitPaperLimitOrder(userId: string, input: PaperOrderInput) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const member = await client.query(
      `SELECT u.id FROM "user" u
         JOIN member_profiles mp ON mp.id=u.id
        WHERE u.id=$1 AND u.status='active' AND mp.status='active'
          AND u.role='member' AND mp.role='member'
        FOR UPDATE OF u,mp`,
      [userId]
    );
    if (!member.rowCount) throw new Error("ACCOUNT_NOT_ELIGIBLE");

    await client.query(
      "INSERT INTO trade_accounts(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",
      [userId]
    );
    const account = await client.query(
      "SELECT paper_trading_enabled,live_trading_enabled,account_status FROM trade_accounts WHERE user_id=$1 FOR UPDATE",
      [userId]
    );
    if (!account.rows[0]?.paper_trading_enabled || account.rows[0]?.account_status !== "active") {
      throw new Error("PAPER_ACCOUNT_DISABLED");
    }
    if (account.rows[0]?.live_trading_enabled) throw new Error("LIVE_TRADING_MUST_REMAIN_DISABLED");

    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["idempotency:" + input.idempotencyKey]);
    const prior = await client.query(
      "SELECT id,user_id,status,quantity::text,limit_price::text,side FROM trade_orders WHERE idempotency_key=$1",
      [input.idempotencyKey]
    );
    if (prior.rowCount) {
      if (prior.rows[0].user_id !== userId) throw new Error("IDEMPOTENCY_KEY_CONFLICT");
      const priorFills = await client.query(
        "SELECT id,price::text,quantity::text,quote_notional::text,fee_amount::text,executed_at FROM trade_matches WHERE maker_order_id=$1 OR taker_order_id=$1 ORDER BY executed_at,id",
        [prior.rows[0].id]
      );
      await client.query("COMMIT");
      return { duplicate: true, order: prior.rows[0], fills: priorFills.rows, executionMode: "paper" as const };
    }

    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["instrument:" + input.instrument]);
    const instrument = await client.query(
      `SELECT id,venue_code,instrument_code,status,live_enabled
         FROM trade_instruments
        WHERE instrument_code=$1 AND status='active' AND live_enabled=false
        FOR SHARE`,
      [input.instrument]
    );
    if (!instrument.rowCount) throw new Error("INSTRUMENT_NOT_ACTIVE");

    const inserted = await client.query(
      `INSERT INTO trade_orders
        (user_id,instrument_id,client_order_id,execution_mode,side,order_type,
         quantity,limit_price,status,time_in_force,idempotency_key)
       VALUES($1,$2,$3,'paper',$4,'limit',$5::numeric,$6::numeric,'pending_risk',$7,$8)
       RETURNING id,status,quantity::text,limit_price::text,side`,
      [userId,instrument.rows[0].id,input.clientOrderId,input.side,input.quantity,input.limitPrice,input.timeInForce,input.idempotencyKey]
    );
    const order = inserted.rows[0];

    const makerSide: PaperSide = input.side === "buy" ? "sell" : "buy";
    const pricePredicate = input.side === "buy" ? "o.limit_price <= $3::numeric" : "o.limit_price >= $3::numeric";
    const priceSort = input.side === "buy" ? "o.limit_price ASC" : "o.limit_price DESC";
    const candidates = await client.query(
      `SELECT o.id,o.user_id,o.side,o.quantity::text,o.limit_price::text,o.created_at,
              (o.quantity - COALESCE((SELECT sum(m.quantity) FROM trade_matches m
                WHERE m.maker_order_id=o.id OR m.taker_order_id=o.id),0))::text AS remaining
         FROM trade_orders o
        WHERE o.instrument_id=$1 AND o.side=$2
          AND o.status IN ('accepted','partially_filled')
          AND ${pricePredicate}
          AND EXISTS (
            SELECT 1 FROM trade_risk_decisions rd
             WHERE rd.order_id=o.id AND rd.decision='allow'
               AND rd.data_consistent AND rd.evidence_complete
               AND rd.logs_complete AND rd.tools_healthy
          )
        ORDER BY ${priceSort},o.created_at ASC,o.id ASC
        FOR UPDATE OF o`,
      [instrument.rows[0].id,makerSide,input.limitPrice]
    );

    const selfMatch = candidates.rows.find((row) => row.user_id === userId);
    if (selfMatch) {
      const rejected = await client.query(
        `INSERT INTO trade_risk_decisions
          (order_id,decision,reason_codes,evidence_snapshot,data_consistent,evidence_complete,logs_complete,tools_healthy,evaluated_by)
         VALUES($1,'reject','["SELF_TRADE_PREVENTED"]'::jsonb,$2::jsonb,true,true,true,true,'lym-paper-risk-engine:v1')
         RETURNING id`,
        [order.id,JSON.stringify({instrument:input.instrument,side:input.side,quantity:input.quantity,limitPrice:input.limitPrice})]
      );
      await client.query(
        "UPDATE trade_orders SET status='rejected',risk_decision_id=$2,rejection_code='SELF_TRADE_PREVENTED',updated_at=now() WHERE id=$1",
        [order.id,rejected.rows[0].id]
      );
      await client.query("COMMIT");
      return { duplicate: false, order: { ...order, status: "rejected" }, fills: [], reason: "SELF_TRADE_PREVENTED", executionMode: "paper" as const };
    }

    const evidence = {
      mode: "paper",
      instrument: { id: instrument.rows[0].id, code: instrument.rows[0].instrument_code, status: instrument.rows[0].status, liveEnabled: instrument.rows[0].live_enabled },
      order: { userId, side: input.side, quantity: input.quantity, limitPrice: input.limitPrice, timeInForce: input.timeInForce, clientOrderId: input.clientOrderId, idempotencyKey: input.idempotencyKey },
      checks: { accountActive: true, paperAccountEnabled: true, liveTradingDisabled: true, instrumentActive: true, selfTradeChecked: true, databaseTransactionOpen: true },
    };
    const risk = await client.query(
      `INSERT INTO trade_risk_decisions
        (order_id,decision,reason_codes,evidence_snapshot,data_consistent,evidence_complete,logs_complete,tools_healthy,evaluated_by)
       VALUES($1,'allow','[]'::jsonb,$2::jsonb,true,true,true,true,'lym-paper-risk-engine:v1')
       RETURNING id`,
      [order.id,JSON.stringify(evidence)]
    );
    await client.query(
      "UPDATE trade_orders SET status='accepted',risk_decision_id=$2,updated_at=now() WHERE id=$1",
      [order.id,risk.rows[0].id]
    );

    const requestedUnits = toUnits(input.quantity);
    const availableUnits = candidates.rows.reduce((sum, row) => sum + toUnits(row.remaining), 0n);
    if (input.timeInForce === "FOK" && availableUnits < requestedUnits) {
      await client.query(
        "UPDATE trade_orders SET status='canceled',rejection_code='FOK_NOT_FULLY_FILLABLE',updated_at=now() WHERE id=$1",
        [order.id]
      );
      await client.query("COMMIT");
      return { duplicate: false, order: { ...order, status: "canceled" }, fills: [], reason: "FOK_NOT_FULLY_FILLABLE", executionMode: "paper" as const };
    }

    let remainingUnits = requestedUnits;
    const fills: Array<Record<string, string>> = [];
    for (const maker of candidates.rows) {
      if (remainingUnits <= 0n) break;
      const makerRemainingUnits = toUnits(maker.remaining);
      if (makerRemainingUnits <= 0n) continue;
      const fillUnits = remainingUnits < makerRemainingUnits ? remainingUnits : makerRemainingUnits;
      const fillQuantity = fromUnits(fillUnits);
      const makerPrice = maker.limit_price;
      const match = await client.query(
        `INSERT INTO trade_matches
          (venue_code,venue_execution_id,instrument_id,maker_order_id,taker_order_id,
           price,quantity,quote_notional,fee_rate_bps,fee_amount,fee_payer_policy,execution_mode)
         VALUES($1,$2,$3,$4,$5,$6::numeric,$7::numeric,$6::numeric*$7::numeric,100,
           ceil(($6::numeric*$7::numeric)*0.01*1000000000000000000)/1000000000000000000,
           'unassigned','paper')
         RETURNING id,price::text,quantity::text,quote_notional::text,fee_amount::text,executed_at`,
        [instrument.rows[0].venue_code,"paper:"+order.id+":"+maker.id+":"+fills.length,instrument.rows[0].id,maker.id,order.id,makerPrice,fillQuantity]
      );
      fills.push(match.rows[0]);
      remainingUnits -= fillUnits;
    }

    if (remainingUnits > 0n && input.timeInForce === "IOC") {
      await client.query(
        "UPDATE trade_orders SET status='canceled',updated_at=now() WHERE id=$1 AND status IN ('accepted','partially_filled')",
        [order.id]
      );
    }

    const finalOrder = await client.query(
      "SELECT id,status,quantity::text,limit_price::text,side FROM trade_orders WHERE id=$1",
      [order.id]
    );
    await client.query("COMMIT");
    return {
      duplicate: false,
      order: finalOrder.rows[0],
      fills,
      remainingQuantity: fromUnits(remainingUnits),
      executionMode: "paper" as const,
      feeRateBps: 100,
      feePayerPolicy: "unassigned",
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
