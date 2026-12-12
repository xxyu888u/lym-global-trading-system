import { headers } from "next/headers";
import { auth } from "@/lib/auth";

/** Deny by default. Only server-side allowlisted Better Auth user IDs may administer LYM. */
export async function hasAdminAccess(): Promise<boolean> {
  const allowlist = (process.env.ADMIN_USER_IDS || "").split(",").map((v) => v.trim()).filter(Boolean);
  if (!allowlist.length) return false;
  const session = await auth.api.getSession({ headers: headers() });
  return Boolean(session?.user?.id && allowlist.includes(session.user.id));
}

export function isAdminAuthConfigured(): boolean {
  return (process.env.ADMIN_USER_IDS || "").split(",").some((v) => v.trim().length > 0);
}
