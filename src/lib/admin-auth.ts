import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

function idsFromEnv(name: string): string[] {
  return (process.env[name] || "").split(",").map((v) => v.trim()).filter(Boolean);
}

/** Founder authority is disabled: no account can receive founder/super-admin privileges. */
export function getUniqueFounderUserId(): string | null {
  return null;
}

/** Founder/super-admin privileges have been revoked platform-wide. */
export async function hasSuperAdminAccess(): Promise<boolean> {
  return false;
}

/** Admin access is limited to separately authorized ordinary administrators. */
export async function hasAdminAccess(): Promise<boolean> {
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  if (!userId) return false;
  if (idsFromEnv("ADMIN_USER_IDS").includes(userId)) return true;
  try {
    const result = await getPool().query(
      "SELECT 1 WHERE EXISTS (SELECT 1 FROM \"user\" WHERE id=$1 AND role='admin' AND status='active') OR EXISTS (SELECT 1 FROM member_profiles WHERE id=$1 AND role='admin' AND status='active') LIMIT 1",
      [userId]
    );
    return Boolean(result.rowCount);
  } catch {
    return false;
  }
}

export function isAdminAuthConfigured(): boolean {
  return idsFromEnv("ADMIN_USER_IDS").length > 0;
}
