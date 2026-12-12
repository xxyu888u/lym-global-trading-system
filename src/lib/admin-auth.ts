import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

function idsFromEnv(name: string): string[] {
  return (process.env[name] || "").split(",").map((v) => v.trim()).filter(Boolean);
}

/** Founder authority remains disabled until a verified, unique account is explicitly assigned. */
export function getUniqueFounderUserId(): string | null {
  return null;
}

export async function hasSuperAdminAccess(): Promise<boolean> {
  return false;
}

/** An allowlisted administrator must have an active identity and no blocked profile state. */
export async function hasAdminAccess(): Promise<boolean> {
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  if (!userId) return false;
  try {
    const result = await getPool().query(
      `SELECT
        (EXISTS (SELECT 1 FROM "user" WHERE id=$1 AND status='active')
         AND NOT EXISTS (SELECT 1 FROM "user" WHERE id=$1 AND status IN ('suspended','deleted'))
         AND NOT EXISTS (SELECT 1 FROM member_profiles WHERE id=$1 AND status IN ('suspended','deleted'))) AS active,
        (EXISTS (SELECT 1 FROM "user" WHERE id=$1 AND role='admin' AND status='active')
         OR EXISTS (SELECT 1 FROM member_profiles WHERE id=$1 AND role='admin' AND status='active')) AS database_admin`,
      [userId]
    );
    const row = result.rows[0];
    if (!row?.active) return false;
    return idsFromEnv("ADMIN_USER_IDS").includes(userId) || Boolean(row.database_admin);
  } catch {
    return false;
  }
}

export function isAdminAuthConfigured(): boolean {
  return idsFromEnv("ADMIN_USER_IDS").length > 0;
}
