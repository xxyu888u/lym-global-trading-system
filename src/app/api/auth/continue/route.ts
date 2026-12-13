import { headers } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { resolveAccountRole } from "@/lib/account-role";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/auth", request.url));
  }

  try {
    const { role } = await resolveAccountRole(session.user.id);
    const destination = role === "founder" ? "/admin" : role === "ai_manager" ? "/ai-management" : role === "admin" ? "/dashboard" : "/dashboard";
    return NextResponse.redirect(new URL(destination, request.url));
  } catch {
    // Fail closed to the ordinary workspace; /admin independently checks authorization.
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
}
