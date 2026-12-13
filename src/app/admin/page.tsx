import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { hasSuperAdminAccess } from "@/lib/admin-auth";
import AdminConsole from "./admin-console";

export const metadata: Metadata = { title: "创始人工作区", robots: { index: false, follow: false } };

export default async function Admin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) redirect("/auth");
  if (!(await hasSuperAdminAccess())) redirect("/api/auth/continue");
  return <AdminConsole />;
}
