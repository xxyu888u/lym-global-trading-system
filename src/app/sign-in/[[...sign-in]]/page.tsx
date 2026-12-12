import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";
import Link from "next/link";

export default function SignInPage() {
  return (
    <main className="wrap form-wrap">
      <div className="eyebrow">LYM 全球平台 / 账户</div>
      <h1>欢迎<em>回来。</em></h1>
      <p className="admin-intro">使用已验证的邮箱地址或手机号码登录。验证码由 Clerk 安全发送。</p>
      <Suspense fallback={<div className="notice">正在加载安全登录组件…</div>}>
        <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" />
      </Suspense>
      <p><Link href="/sign-up">还没有账户？立即注册</Link> · <Link href="/">返回平台首页</Link></p>
    </main>
  );
}
