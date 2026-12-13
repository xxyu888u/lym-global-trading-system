import type { Metadata } from "next";
export const metadata: Metadata = { title: "登录", robots: { index: false, follow: false } };
import { redirect } from "next/navigation";
export default function Login(){redirect("/sign-in");}
