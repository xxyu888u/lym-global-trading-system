import type { Metadata } from "next";
import { redirect } from "next/navigation";
export const metadata: Metadata = { title: "登录", robots: { index: false, follow: false } };

export default function Login(){redirect("/sign-in");}
