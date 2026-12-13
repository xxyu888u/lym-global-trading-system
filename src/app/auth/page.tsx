import type { Metadata } from "next";
import AuthPanel from "./auth-panel";
export const metadata: Metadata = { title: "登录与注册", robots: { index: false, follow: false } };


export default function AuthPage() {
  return <AuthPanel />;
}
