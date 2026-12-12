"use client";

import { Show, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";

export function AuthNav() {
  return (
    <Suspense fallback={<Link href="/sign-in">Sign in</Link>}>
      <Show when="signed-out">
        <Link href="/sign-in">Sign in</Link>
        <Link href="/sign-up">Create account</Link>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </Suspense>
  );
}
