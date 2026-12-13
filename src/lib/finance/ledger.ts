import type { PoolClient } from "pg";

export function toMinorUnits(amount: string, scale: number): bigint {
  if (!Number.isInteger(scale) || scale < 0 || scale > 18) throw new Error("ASSET_SCALE_INVALID");
  if (!/^(?:0|[1-9][0-9]{0,19})(?:\.[0-9]{1,18})?$/.test(amount)) throw new Error("AMOUNT_FORMAT_INVALID");
  const [whole, fraction = ""] = amount.split(".");
  if (fraction.length > scale) throw new Error("AMOUNT_EXCEEDS_ASSET_PRECISION");
  const units = BigInt(whole) * (10n ** BigInt(scale)) + BigInt((fraction + "0".repeat(scale)).slice(0, scale) || "0");
  if (units <= 0n || units > 9223372036854775807n) throw new Error("AMOUNT_OUT_OF_LEDGER_RANGE");
  return units;
}

export async function getAssetScale(client: PoolClient, assetCode: string): Promise<number> {
  const result = await client.query(
    "SELECT asset_scale FROM asset_definitions WHERE asset_code=$1 AND status='active' FOR SHARE",
    [assetCode]
  );
  if (!result.rowCount) throw new Error("ASSET_NOT_ACTIVE");
  return Number(result.rows[0].asset_scale);
}

export async function getUserAssetAccount(client: PoolClient, userId: string, assetCode: string): Promise<string> {
  await client.query(
    `INSERT INTO asset_accounts(account_kind,owner_user_id,asset_code)
     VALUES('user',$1,$2) ON CONFLICT(owner_user_id,asset_code) WHERE account_kind='user' DO NOTHING`,
    [userId,assetCode]
  );
  const account = await client.query(
    "SELECT id FROM asset_accounts WHERE account_kind='user' AND owner_user_id=$1 AND asset_code=$2 FOR UPDATE",
    [userId,assetCode]
  );
  if (!account.rowCount) throw new Error("ASSET_ACCOUNT_NOT_FOUND");
  // Match the database trigger's lock order: account row first, then freeze control.
  const control = await client.query(
    "SELECT is_frozen FROM user_asset_controls WHERE user_id=$1 FOR UPDATE",
    [userId]
  );
  if (!control.rowCount) throw new Error("ASSET_CONTROL_MISSING");
  if (control.rows[0].is_frozen) throw new Error("ASSETS_FROZEN");
  return account.rows[0].id;
}

export async function getSystemAssetAccount(client: PoolClient, systemCode: string, assetCode: string): Promise<string> {
  const account = await client.query(
    "SELECT id FROM asset_accounts WHERE account_kind='system' AND system_code=$1 AND asset_code=$2 FOR UPDATE",
    [systemCode,assetCode]
  );
  if (!account.rowCount) throw new Error("SYSTEM_ASSET_ACCOUNT_NOT_CONFIGURED");
  return account.rows[0].id;
}

export async function postBalancedAssetTransaction(
  client: PoolClient,
  input: {
    idempotencyKey: string;
    transactionType: "deposit" | "withdrawal" | "transfer" | "adjustment" | "fee" | "reversal";
    externalReference: string;
    createdBy: string;
    metadata: Record<string, unknown>;
    entries: Array<{ accountId: string; amountMinor: bigint }>;
  }
): Promise<string> {
  if (input.entries.length < 2) throw new Error("LEDGER_REQUIRES_TWO_ENTRIES");
  const total = input.entries.reduce((sum, entry) => sum + entry.amountMinor, 0n);
  if (total !== 0n) throw new Error("LEDGER_TRANSACTION_NOT_BALANCED");
  for (const entry of input.entries) {
    if (entry.amountMinor === 0n || entry.amountMinor < -9223372036854775808n || entry.amountMinor > 9223372036854775807n) {
      throw new Error("LEDGER_ENTRY_OUT_OF_RANGE");
    }
  }
  const inserted = await client.query(
    `INSERT INTO asset_transactions(idempotency_key,transaction_type,external_reference,created_by,metadata)
     VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id`,
    [input.idempotencyKey,input.transactionType,input.externalReference,input.createdBy,JSON.stringify(input.metadata)]
  );
  const transactionId = inserted.rows[0].id as string;
  for (const entry of input.entries) {
    await client.query(
      "INSERT INTO asset_ledger_entries(transaction_id,account_id,amount_minor) VALUES($1,$2,$3::bigint)",
      [transactionId,entry.accountId,entry.amountMinor.toString()]
    );
  }
  return transactionId;
}
