import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

const enabled = Boolean(process.env.DATABASE_URL);
test("PostgreSQL trading and financial approval guardrails", { skip: !enabled }, async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
  const founder = "ci-founder-" + suffix;
  const seller = "ci-seller-" + suffix;
  const buyer = "ci-buyer-" + suffix;
  const instrumentCode = "CI-" + suffix;
  try {
    for (const [id, role] of [[founder,"member"],[seller,"member"],[buyer,"member"]]) {
      await pool.query('INSERT INTO "user"(id,role,status) VALUES($1,$2,\'active\')',[id,role]);
      await pool.query("INSERT INTO member_profiles(id,role,status) VALUES($1,'member','active')",[id]);
    }

    const sellerAsset = await pool.query(
      "SELECT id FROM asset_accounts WHERE account_kind='user' AND owner_user_id=$1 AND asset_code='USD'",
      [seller]
    );
    const depositClearing = await pool.query(
      "SELECT id FROM asset_accounts WHERE account_kind='system' AND system_code='DEPOSIT_CLEARING' AND asset_code='USD'"
    );
    const withdrawalPayable = await pool.query(
      "SELECT id FROM asset_accounts WHERE account_kind='system' AND system_code='WITHDRAWAL_PAYABLE' AND asset_code='USD'"
    );
    const custodySettlement = await pool.query(
      "SELECT id FROM asset_accounts WHERE account_kind='system' AND system_code='CUSTODY_SETTLEMENT' AND asset_code='USD'"
    );
    assert.equal(sellerAsset.rowCount,1);
    assert.equal(depositClearing.rowCount,1);
    assert.equal(withdrawalPayable.rowCount,1);
    assert.equal(custodySettlement.rowCount,1);
    const ledgerClient=await pool.connect();
    let depositTransactionId;
    try {
      await ledgerClient.query("BEGIN");
      const tx=await ledgerClient.query(
        "INSERT INTO asset_transactions(idempotency_key,transaction_type,created_by,metadata) VALUES($1,'deposit',$2,'{}'::jsonb) RETURNING id",
        ["ci-ledger-deposit-"+suffix,founder]
      );
      depositTransactionId=tx.rows[0].id;
      await ledgerClient.query(
        "INSERT INTO asset_ledger_entries(transaction_id,account_id,amount_minor) VALUES($1,$2,10000),($1,$3,-10000)",
        [depositTransactionId,sellerAsset.rows[0].id,depositClearing.rows[0].id]
      );
      await ledgerClient.query("COMMIT");
    } catch (error) {
      await ledgerClient.query("ROLLBACK").catch(()=>undefined);
      throw error;
    } finally { ledgerClient.release(); }
    const balance=await pool.query(
      "SELECT balance_minor::text FROM user_asset_balances WHERE user_id=$1 AND asset_code='USD'",
      [seller]
    );
    assert.equal(balance.rows[0].balance_minor,"10000");
    await assert.rejects(
      pool.query("UPDATE asset_ledger_entries SET amount_minor=9999 WHERE transaction_id=$1",[depositTransactionId]),
      /LYM_LEDGER_IS_APPEND_ONLY/
    );

    const insufficient=await pool.connect();
    try {
      await insufficient.query("BEGIN");
      const tx=await insufficient.query(
        "INSERT INTO asset_transactions(idempotency_key,transaction_type,created_by,metadata) VALUES($1,'withdrawal',$2,'{}'::jsonb) RETURNING id",
        ["ci-ledger-overdraft-"+suffix,founder]
      );
      await insufficient.query(
        "INSERT INTO asset_ledger_entries(transaction_id,account_id,amount_minor) VALUES($1,$2,-10001),($1,$3,10001)",
        [tx.rows[0].id,sellerAsset.rows[0].id,withdrawalPayable.rows[0].id]
      );
      await assert.rejects(insufficient.query("COMMIT"),/LYM_INSUFFICIENT_ASSET_BALANCE/);
      await insufficient.query("ROLLBACK").catch(()=>undefined);
    } finally { insufficient.release(); }

    const reserveTest=await pool.connect();
    try {
      await reserveTest.query("BEGIN");
      const tx=await reserveTest.query(
        "INSERT INTO asset_transactions(idempotency_key,transaction_type,created_by,metadata) VALUES($1,'adjustment',$2,'{}'::jsonb) RETURNING id",
        ["ci-negative-system-reserve-"+suffix,founder]
      );
      await reserveTest.query(
        "INSERT INTO asset_ledger_entries(transaction_id,account_id,amount_minor) VALUES($1,$2,-1),($1,$3,1)",
        [tx.rows[0].id,withdrawalPayable.rows[0].id,custodySettlement.rows[0].id]
      );
      await assert.rejects(reserveTest.query("COMMIT"),/LYM_NEGATIVE_SYSTEM_RESERVE/);
      await reserveTest.query("ROLLBACK").catch(()=>undefined);
    } finally { reserveTest.release(); }

    await pool.query(
      "UPDATE user_asset_controls SET is_frozen=true,freeze_reason='CI frozen account test',frozen_by=$2,frozen_at=now() WHERE user_id=$1",
      [seller,founder]
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO asset_ledger_entries(transaction_id,account_id,amount_minor)
         SELECT gen_random_uuid(),$1,100 FROM asset_accounts WHERE id=$1`,
        [sellerAsset.rows[0].id]
      ),
      /LYM_ASSETS_FROZEN/
    );
    await pool.query(
      "UPDATE user_asset_controls SET is_frozen=false,freeze_reason=NULL,frozen_by=NULL,frozen_at=NULL WHERE user_id=$1",
      [seller]
    );

    const instrument = await pool.query(
      `INSERT INTO trade_instruments(venue_code,instrument_code,base_asset,quote_asset,instrument_type,status,live_enabled)
       VALUES('LYM_INTERNAL',$1,'TST','USD','spot','active',false) RETURNING id`,
      [instrumentCode]
    );
    const instrumentId = instrument.rows[0].id;

    async function createAcceptedOrder(userId, side, clientId) {
      const inserted = await pool.query(
        `INSERT INTO trade_orders(user_id,instrument_id,client_order_id,execution_mode,side,order_type,
          quantity,limit_price,status,time_in_force,idempotency_key)
         VALUES($1,$2,$3,'paper',$4,'limit',2,100,'pending_risk','GTC',$5) RETURNING id`,
        [userId,instrumentId,clientId,side,"idem-"+clientId]
      );
      const orderId = inserted.rows[0].id;
      const risk = await pool.query(
        `INSERT INTO trade_risk_decisions(order_id,decision,reason_codes,evidence_snapshot,
          data_consistent,evidence_complete,logs_complete,tools_healthy,evaluated_by)
         VALUES($1,'allow','[]'::jsonb,'{"ci":true}'::jsonb,true,true,true,true,'ci-test') RETURNING id`,
        [orderId]
      );
      await pool.query("UPDATE trade_orders SET status='accepted',risk_decision_id=$2 WHERE id=$1",[orderId,risk.rows[0].id]);
      return orderId;
    }

    const makerId = await createAcceptedOrder(seller,"sell","maker-"+suffix);
    const takerId = await createAcceptedOrder(buyer,"buy","taker-"+suffix);
    const match = await pool.query(
      `INSERT INTO trade_matches(venue_code,venue_execution_id,instrument_id,maker_order_id,taker_order_id,
        price,quantity,quote_notional,fee_rate_bps,fee_amount,fee_payer_policy,execution_mode)
       VALUES('LYM_INTERNAL',$1,$2,$3,$4,100,2,200,100,2,'unassigned','paper')
       RETURNING id,fee_amount::text`,
      ["execution-"+suffix,instrumentId,makerId,takerId]
    );
    assert.equal(match.rows[0].fee_amount,"2.000000000000000000");
    const states = await pool.query("SELECT status FROM trade_orders WHERE id=ANY($1::uuid[]) ORDER BY status",[ [makerId,takerId] ]);
    assert.deepEqual(states.rows.map((row)=>row.status),["filled","filled"]);
    const events = await pool.query("SELECT count(*)::int AS n FROM trade_order_events WHERE order_id=ANY($1::uuid[])",[[makerId,takerId]]);
    assert.ok(events.rows[0].n >= 6);

    await assert.rejects(
      pool.query("UPDATE trade_matches SET quantity=3 WHERE id=$1",[match.rows[0].id]),
      /LYM_TRADE_RECORD_APPEND_ONLY/
    );

    const selfMaker = await createAcceptedOrder(seller,"sell","self-maker-"+suffix);
    const selfTaker = await createAcceptedOrder(seller,"buy","self-taker-"+suffix);
    await assert.rejects(
      pool.query(
        `INSERT INTO trade_matches(venue_code,venue_execution_id,instrument_id,maker_order_id,taker_order_id,
          price,quantity,quote_notional,fee_rate_bps,fee_amount,fee_payer_policy,execution_mode)
         VALUES('LYM_INTERNAL',$1,$2,$3,$4,100,1,100,100,1,'unassigned','paper')`,
        ["self-execution-"+suffix,instrumentId,selfMaker,selfTaker]
      ),
      /LYM_SELF_TRADE_PREVENTED/
    );

    await assert.rejects(
      pool.query(
        `INSERT INTO trade_orders(user_id,instrument_id,client_order_id,execution_mode,side,order_type,
          quantity,limit_price,status,time_in_force,idempotency_key)
         VALUES($1,$2,$3,'paper','buy','limit',1,100,'accepted','GTC',$4)`,
        [buyer,instrumentId,"bypass-"+suffix,"bypass-idem-"+suffix]
      ),
      /LYM_ORDER_MUST_START_BEFORE_RISK_APPROVAL/
    );

    const concurrentMaker = await createAcceptedOrder(seller,"sell","concurrent-maker-"+suffix);
    const concurrentBuyerA = await createAcceptedOrder(buyer,"buy","concurrent-buyer-a-"+suffix);
    const concurrentBuyerB = await createAcceptedOrder(founder,"buy","concurrent-buyer-b-"+suffix);
    const attempts = await Promise.allSettled([
      pool.query(
        `INSERT INTO trade_matches(venue_code,venue_execution_id,instrument_id,maker_order_id,taker_order_id,
          price,quantity,quote_notional,fee_rate_bps,fee_amount,fee_payer_policy,execution_mode)
         VALUES('LYM_INTERNAL',$1,$2,$3,$4,100,2,200,100,2,'unassigned','paper')`,
        ["concurrent-fill-a-"+suffix,instrumentId,concurrentMaker,concurrentBuyerA]
      ),
      pool.query(
        `INSERT INTO trade_matches(venue_code,venue_execution_id,instrument_id,maker_order_id,taker_order_id,
          price,quantity,quote_notional,fee_rate_bps,fee_amount,fee_payer_policy,execution_mode)
         VALUES('LYM_INTERNAL',$1,$2,$3,$4,100,2,200,100,2,'unassigned','paper')`,
        ["concurrent-fill-b-"+suffix,instrumentId,concurrentMaker,concurrentBuyerB]
      ),
    ]);
    assert.equal(attempts.filter((item)=>item.status==="fulfilled").length,1);
    assert.equal(attempts.filter((item)=>item.status==="rejected").length,1);
    const concurrentState=await pool.query(
      "SELECT o.id,o.status,COALESCE(sum(m.quantity),0)::text AS filled FROM trade_orders o LEFT JOIN trade_matches m ON m.maker_order_id=o.id OR m.taker_order_id=o.id WHERE o.id=ANY($1::uuid[]) GROUP BY o.id,o.status",
      [[concurrentMaker,concurrentBuyerA,concurrentBuyerB]]);
    assert.equal(concurrentState.rows.filter((row)=>row.id===concurrentMaker && row.status==="filled" && row.filled==="2.000000000000000000").length,1);
    const request = await pool.query(
      `INSERT INTO financial_operation_requests(request_key,requester_user_id,operation_type,asset_code,amount,
        subject_user_id,beneficiary_snapshot,operation_payload,payload_sha256,evidence_reference,expires_at)
       VALUES($1,$2,'deposit_credit','USD',25,$3,'{"beneficiaryReference":"opaque-beneficiary-ref"}'::jsonb,
        '{"purpose":"CI test"}'::jsonb,repeat('a',64),'ci-evidence-ref',now()+interval '1 day')
       RETURNING id,payload_sha256`,
      ["request-"+suffix,seller,buyer]
    );
    const requestId=request.rows[0].id;
    await assert.rejects(
      pool.query(
        `UPDATE financial_operation_requests SET status='approved',approver_user_id=$2,
          decision_note='Self approval should fail',decided_at=now() WHERE id=$1`,
        [requestId,seller]
      ),
      /LYM_FINANCIAL_SELF_APPROVAL_FORBIDDEN/
    );
    await pool.query(
      `UPDATE financial_operation_requests SET status='approved',approver_user_id=$2,
        decision_note='Founder approval for CI test',decided_at=now() WHERE id=$1`,
      [requestId,founder]
    );
    await assert.rejects(
      pool.query("UPDATE financial_operation_requests SET amount=26 WHERE id=$1",[requestId]),
      /LYM_FINANCIAL_REQUEST_PAYLOAD_IMMUTABLE/
    );
    const buyerAsset=await pool.query(
      "SELECT id FROM asset_accounts WHERE account_kind='user' AND owner_user_id=$1 AND asset_code='USD'",
      [buyer]
    );
    const approvalClient=await pool.connect();
    let financialTransactionId;
    try {
      await approvalClient.query("BEGIN");
      await approvalClient.query(
        "UPDATE financial_operation_requests SET status='consumed',consumed_at=now(),execution_reference=$2 WHERE id=$1 AND status='approved'",
        [requestId,"ci-execution-"+suffix]
      );
      const tx=await approvalClient.query(
        "INSERT INTO asset_transactions(idempotency_key,transaction_type,external_reference,created_by,metadata) VALUES($1,'deposit',$2,$3,'{}'::jsonb) RETURNING id",
        ["financial-approval:"+requestId,"ci-execution-"+suffix,founder]
      );
      financialTransactionId=tx.rows[0].id;
      await approvalClient.query(
        "INSERT INTO asset_ledger_entries(transaction_id,account_id,amount_minor) VALUES($1,$2,2500),($1,$3,-2500)",
        [financialTransactionId,buyerAsset.rows[0].id,depositClearing.rows[0].id]
      );
      await approvalClient.query(
        `INSERT INTO asset_operation_executions
          (approval_request_id,asset_transaction_id,operation_type,payload_sha256,executed_by,execution_reference)
         VALUES($1,$2,'deposit_credit',$3,$4,$5)`,
        [requestId,financialTransactionId,request.rows[0].payload_sha256,founder,"ci-execution-"+suffix]
      );
      await approvalClient.query("COMMIT");
    } catch(error) {
      await approvalClient.query("ROLLBACK").catch(()=>undefined);
      throw error;
    } finally { approvalClient.release(); }
    const financialEvents=await pool.query("SELECT count(*)::int AS n FROM financial_operation_events WHERE request_id=$1",[requestId]);
    assert.equal(financialEvents.rows[0].n,3);
    const buyerBalance=await pool.query(
      "SELECT balance_minor::text FROM user_asset_balances WHERE user_id=$1 AND asset_code='USD'",
      [buyer]
    );
    assert.equal(buyerBalance.rows[0].balance_minor,"2500");
    const execution=await pool.query("SELECT count(*)::int AS n FROM asset_operation_executions WHERE approval_request_id=$1",[requestId]);
    assert.equal(execution.rows[0].n,1);
  } finally {
    await pool.end();
  }
});
