"use client";

import type { ReactNode } from "react";

// Public-first launch: do not initialize Clerk globally.
// Authentication is isolated to its own routes while credentials are configured.
export function AuthProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
