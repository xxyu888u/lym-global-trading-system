import type { PoolClient } from "pg";
import { getUniqueFounderUserId } from "@/lib/admin-auth";

export type ApprovedFinancialOperation = {
  id: string;
  operation_type: string;
  asset_code: string;
  amount: string;
  subject_user_id: string;
  beneficiary_snapshot: Record<string, unknown>;
  operation_payload: Record<string, unknown>;
  payload_sha256: string;
};

/**
 * Consume one exact Founder-approved operation inside the same DB transaction
 * that performs the corresponding ledger mutation. Callers MUST commit the
 * ledger write and this consumption together, or roll both back.
 *
 * This helper does not move money itself and is not wired to any live payment,
 * custody, withdrawal, or settlement rail.
 */
export async function consumeFounderApprovedFinancialOperation(
  client: PoolClient,
  input: {
    requestId: string;
    executionReference: string;
    expectedPayloadSha256: string;
    actingFounderUserId: string;
  }
): Promise<ApprovedFinancialOperation> {
  const founderId = getUniqueFounderUserId();
  if (!founderId || input.actingFounderUserId !== founderId) {
    throw new Error("FOUNDER_ONLY_FINANCIAL_EXECUTION");
  }
  if (!/^[0-9a-f]{64}$/.test(input.expectedPayloadSha256)) {
    throw new Error("INVALID_FINANCIAL_PAYLOAD_HASH");
  }
  if (!/^[A-Za-z0-9:_-]{8,160}$/.test(input.executionReference)) {
    throw new Error("INVALID_EXECUTION_REFERENCE");
  }

  const selected = await client.query(
    `SELECT id,operation_type,asset_code,amount::text,subject_user_id,
            beneficiary_snapshot,operation_payload,payload_sha256,
            status,approver_user_id,expires_at
       FROM financial_operation_requests
      WHERE id=$1
      FOR UPDATE`,
    [input.requestId]
  );
  if (!selected.rowCount) throw new Error("FINANCIAL_APPROVAL_NOT_FOUND");
  const row = selected.rows[0];
  if (row.status !== "approved") throw new Error("FINANCIAL_APPROVAL_NOT_APPROVED");
  if (row.approver_user_id !== founderId) throw new Error("FINANCIAL_APPROVER_NOT_FOUNDER");
  if (row.payload_sha256 !== input.expectedPayloadSha256) throw new Error("FINANCIAL_APPROVAL_PAYLOAD_MISMATCH");
  if (new Date(row.expires_at).getTime() <= Date.now()) throw new Error("FINANCIAL_APPROVAL_EXPIRED");

  const consumed = await client.query(
    `UPDATE financial_operation_requests
        SET status='consumed',consumed_at=now(),execution_reference=$2
      WHERE id=$1 AND status='approved'
      RETURNING id`,
    [input.requestId,input.executionReference]
  );
  if (consumed.rowCount !== 1) throw new Error("FINANCIAL_APPROVAL_ALREADY_CONSUMED");

  return {
    id: row.id,
    operation_type: row.operation_type,
    asset_code: row.asset_code,
    amount: row.amount,
    subject_user_id: row.subject_user_id,
    beneficiary_snapshot: row.beneficiary_snapshot,
    operation_payload: row.operation_payload,
    payload_sha256: row.payload_sha256,
  };
}
