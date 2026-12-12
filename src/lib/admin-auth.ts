import { auth } from "@clerk/nextjs/server";

/** Admin access is deny-by-default and based only on a server-side Clerk user-ID allowlist. */
export async function hasAdminAccess(): Promise<boolean> {
  const allowlist = (process.env.ADMIN_CLERK_USER_IDS || "").split(",").map((v) => v.trim()).filter(Boolean);
  if (!allowlist.length) return false;
  const { userId } = await auth();
  return Boolean(userId && allowlist.includes(userId));
}

export function isAdminAuthConfigured(): boolean {
  return (process.env.ADMIN_CLERK_USER_IDS || "").split(",").some((v) => v.trim().length > 0);
}
