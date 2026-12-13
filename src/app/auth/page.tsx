import type { Metadata } from "next";
export const metadata: Metadata = { title: "登录与注册", robots: { index: false, follow: false } };

import AuthPanel from "./auth-panel";

export default function AuthPage() {
  return <AuthPanel />;
}
