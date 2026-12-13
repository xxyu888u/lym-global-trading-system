import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

function idsFromEnv(name: string): string[] {
  return (process.env[name] || "").split(",").map((v) => v.trim()).filter(Boolean);
}

/** A single, explicitly configured identity is the only possible founder. */
export function getUniqueFounderUserId(): string | null {
  const ids = idsFromEnv("SUPER_ADMIN_USER_IDS");
  return ids.length === 1 ? ids[0] : null;
}

async function hasActiveIdentity(userId: string): Promise<boolean> {
  try {
    const result = await getPool().query(
      `SELECT EXISTS (SELECT 1 FROM "user" WHERE id=$1 AND status='active')
        AND NOT EXISTS (SELECT 1 FROM "user" WHERE id=$1 AND status IN ('suspended','deleted'))
        AND NOT EXISTS (SELECT 1 FROM member_profiles WHERE id=$1 AND status <> 'active') AS active`,
      [userId]
    );
    return Boolean(result.rows[0]?.active);
  } catch {
    return false;
  }
}

export async function hasSuperAdminAccess(): Promise<boolean> {
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  const founderId = getUniqueFounderUserId();
  if (!userId || !founderId || userId !== founderId) return false;
  return hasActiveIdentity(userId);
}

/** Founder and separately authorized admins may read the admin workspace; sensitive writes stay founder-only. */
export async function hasAdminAccess(): Promise<boolean> {
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  if (!userId) return false;
  if (await hasSuperAdminAccess()) return true;
  if (!(await hasActiveIdentity(userId))) return false;
  try {
    const result = await getPool().query(
      `SELECT
        (EXISTS (SELECT 1 FROM "user" WHERE id=$1 AND role='admin' AND status='active')
         OR EXISTS (SELECT 1 FROM member_profiles WHERE id=$1 AND role='admin' AND status='active')) AS database_admin`,
      [userId]
    );
    return idsFromEnv("ADMIN_USER_IDS").includes(userId) || Boolean(result.rows[0]?.database_admin);
  } catch {
    return false;
  }
}

export function isAdminAuthConfigured(): boolean {
  return idsFromEnv("ADMIN_USER_IDS").length > 0;
}


/** Exactly one separately provisioned AI operator may access the AI management workspace. */
export async function hasAIManagerAccess(): Promise<boolean> {
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  const configured = (process.env.AI_MANAGER_USER_ID || "").split(",").map(v => v.trim()).filter(Boolean);
  if (!userId || configured.length !== 1 || configured[0] !== userId) return false;
  if (getUniqueFounderUserId() === userId || idsFromEnv("ADMIN_USER_IDS").includes(userId)) return false;
  try {
    const result = await getPool().query(
      `SELECT EXISTS (
         SELECT 1 FROM "user" u
         JOIN member_profiles mp ON mp.id=u.id
         WHERE u.id=$1 AND u.role='ai_operator' AND mp.role='ai_operator'
           AND u.status='active' AND mp.status='active'
       ) AS allowed`,
      [userId]
    );
    return Boolean(result.rows[0]?.allowed);
  } catch {
    return false;
  }
}
