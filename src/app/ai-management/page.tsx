import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { hasAIManagerAccess } from "@/lib/admin-auth";
import AIManagerConsole from "./ai-manager-console";

export const metadata: Metadata = { title: "AI 管理工作区", robots: { index: false, follow: false } };

export default async function AIManagementPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) redirect("/auth");
  if (!(await hasAIManagerAccess())) redirect("/api/auth/continue");
  return <AIManagerConsole />;
}
