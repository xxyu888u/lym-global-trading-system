import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPool } from "@/lib/db";

function idsFromEnv(name: string): string[] {
  return (process.env[name] || "").split(",").map((v) => v.trim()).filter(Boolean);
}

/**
 * A founder identity is valid only when exactly one distinct server-side ID is configured.
 * Misconfiguration fails closed instead of silently creating multiple top-level owners.
 */
export function getUniqueFounderUserId(): string | null {
  const owners = [...new Set(idsFromEnv("SUPER_ADMIN_USER_IDS"))];
  return owners.length === 1 ? owners[0] : null;
}

/** Highest authority: only one server-side owner allowlist entry can grant this role. */
export async function hasSuperAdminAccess(): Promise<boolean> {
  const founderId = getUniqueFounderUserId();
  if (!founderId) return false;
  const session = await auth.api.getSession({ headers: await headers() });
  return Boolean(session?.user?.id && session.user.id === founderId);
}

/** Admin access is derived from the unique founder, admin allowlist, or active server-side role records. */
export async function hasAdminAccess(): Promise<boolean> {
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  if (!userId) return false;
  if (getUniqueFounderUserId() === userId) return true;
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
  return getUniqueFounderUserId() !== null || idsFromEnv("ADMIN_USER_IDS").length > 0;
}
