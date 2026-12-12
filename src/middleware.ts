import { clerkMiddleware } from "@clerk/nextjs/server";

// Next.js 14 uses middleware.ts (not proxy.ts).
// Clerk middleware establishes verified session context; authorization remains
// enforced inside each protected page and Route Handler.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
