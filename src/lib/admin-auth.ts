import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export function hasAdminAccess(request: NextRequest): boolean {
  const configured = process.env.ADMIN_API_TOKEN;
  const supplied = request.headers.get("authorization") || "";
  if (!configured || configured.length < 32 || !supplied.startsWith("Bearer ")) return false;
  const candidate = supplied.slice(7);
  if (candidate.length !== configured.length) return false;
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(configured));
}
