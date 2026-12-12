import { getPool } from "@/lib/db";

export type AccountRole = "founder" | "admin" | "member" | "user";
export type MembershipTier = "daily" | "monthly" | "yearly" | "lifetime";

function idsFromEnv(name: string): string[] {
  return (process.env[name] || "").split(",").map((value) => value.trim()).filter(Boolean);
}

/** Resolve privileges from trusted server-side identity and entitlement records only. */
export async function resolveAccountRole(userId: string): Promise<{
  role: AccountRole;
  membershipTier: MembershipTier | null;
}> {
  if (idsFromEnv("SUPER_ADMIN_USER_IDS").includes(userId)) {
    return { role: "founder", membershipTier: "lifetime" };
  }
  if (idsFromEnv("ADMIN_USER_IDS").includes(userId)) {
    return { role: "admin", membershipTier: null };
  }

  const pool = getPool();
  const [userResult, profileResult, membershipResult] = await Promise.all([
    pool.query('SELECT role,status FROM "user" WHERE id=$1 LIMIT 1', [userId]),
    pool.query("SELECT role,status FROM member_profiles WHERE id=$1 LIMIT 1", [userId]),
    pool.query(
      "SELECT tier FROM membership_entitlements WHERE user_id=$1 AND status='active' AND starts_at<=NOW() AND (tier='lifetime' OR expires_at>NOW()) ORDER BY CASE tier WHEN 'lifetime' THEN 4 WHEN 'yearly' THEN 3 WHEN 'monthly' THEN 2 ELSE 1 END DESC LIMIT 1",
      [userId]
    ),
  ]);

  const user = userResult.rows[0];
  const profile = profileResult.rows[0];
  if (user?.status === "deleted" || profile?.status === "deleted" || user?.status === "suspended" || profile?.status === "suspended") {
    return { role: "user", membershipTier: null };
  }
  if (user?.role === "admin" || (profile?.role === "admin" && profile?.status === "active")) {
    return { role: "admin", membershipTier: null };
  }

  const tier = (membershipResult.rows[0]?.tier as MembershipTier | undefined) || null;
  return tier ? { role: "member", membershipTier: tier } : { role: "user", membershipTier: null };
}
