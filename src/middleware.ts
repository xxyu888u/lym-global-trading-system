import { clerkMiddleware } from "@clerk/nextjs/server";

// Keep Clerk isolated to restricted account/admin routes. Public marketing
// pages must remain available even while authentication credentials are repaired.
export default clerkMiddleware();

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/__clerk/:path*"],
};
