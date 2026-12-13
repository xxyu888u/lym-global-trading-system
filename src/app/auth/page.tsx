import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import AuthPanel from "./auth-panel";

export const metadata: Metadata = { title: "登录与注册", robots: { index: false, follow: false } };

export default async function AuthPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user?.id) redirect("/api/auth/continue");
  return <AuthPanel />;
}
