import type { Metadata } from "next";
export const metadata: Metadata = { title: "注册", robots: { index: false, follow: false } };
import { redirect } from "next/navigation";
export default function Register(){redirect("/sign-up");}
