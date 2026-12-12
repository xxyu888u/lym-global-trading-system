import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

function idsFromEnv(name: string): string[] {
  return (process.env[name] || "").split(",").map((v) => v.trim()).filter(Boolean);
}

/** Highest authority: only a server-side owner allowlist can grant this role. */
export async function hasSuperAdminAccess(): Promise<boolean> {
  const owners = idsFromEnv("SUPER_ADMIN_USER_IDS");
  if (!owners.length) return false;
  const session = await auth.api.getSession({ headers: headers() });
  return Boolean(session?.user?.id && owners.includes(session.user.id));
}

/** Admin access is derived from the owner/admin allowlists or active server-side role records. */
export async function hasAdminAccess(): Promise<boolean> {
  const session = await auth.api.getSession({ headers: headers() });
  const userId = session?.user?.id;
  if (!userId) return false;
  if (idsFromEnv("SUPER_ADMIN_USER_IDS").includes(userId)) return true;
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
  return idsFromEnv("SUPER_ADMIN_USER_IDS").length > 0 || idsFromEnv("ADMIN_USER_IDS").length > 0;
}
