import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";
import Link from "next/link";

export default function SignUpPage() {
  return (
    <main className="wrap form-wrap">
      <div className="eyebrow">LYM 全球平台 / 创建账户</div>
      <h1>加入<em>LYM。</em></h1>
      <p className="admin-intro">可使用邮箱或手机号码注册。请完成验证码验证，确保账户由你本人控制。</p>
      <Suspense fallback={<div className="notice">正在加载安全注册组件…</div>}>
        <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
      </Suspense>
      <p><Link href="/sign-in">已有账户？登录</Link> · <Link href="/">返回平台首页</Link></p>
    </main>
  );
}
