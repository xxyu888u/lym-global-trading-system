import { getPool } from "@/lib/db";
import { getUniqueFounderUserId } from "@/lib/admin-auth";

export type AccountRole = "founder" | "ai_manager" | "admin" | "member" | "user";
export type MembershipTier = "daily" | "monthly" | "yearly" | "lifetime";

/** Resolve privileges from trusted server-side identity and entitlement records only. */
export async function resolveAccountRole(userId: string): Promise<{
  role: AccountRole;
  membershipTier: MembershipTier | null;
}> {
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
  // A blocked or pending account cannot regain privileges from an env allowlist or entitlement.
  if (user?.status !== "active" || (profile && profile.status !== "active")) {
    return { role: "user", membershipTier: null };
  }

  if (getUniqueFounderUserId() === userId) {
    return { role: "founder", membershipTier: "lifetime" };
  }

  const aiManagerIds = (process.env.AI_MANAGER_USER_ID || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (aiManagerIds.length === 1 && aiManagerIds[0] === userId &&
      user?.role === "ai_operator" && profile?.role === "ai_operator") {
    return { role: "ai_manager", membershipTier: null };
  }

  const adminIds = (process.env.ADMIN_USER_IDS || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (adminIds.includes(userId) || user?.role === "admin" || profile?.role === "admin") {
    return { role: "admin", membershipTier: null };
  }

  const tier = (membershipResult.rows[0]?.tier as MembershipTier | undefined) || null;
  return tier ? { role: "member", membershipTier: tier } : { role: "user", membershipTier: null };
}
