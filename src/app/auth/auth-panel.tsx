"use client";

import { useState } from "react";
import { SignIn, SignUp } from "@clerk/nextjs";

export default function AuthPanel() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");

  return (
    <main className="wrap form-wrap auth-wrap">
      <div className="eyebrow">LYM GLOBAL / 安全账户入口</div>
      <h1>{mode === "sign-in" ? <>欢迎<em>回来。</em></> : <>加入<em>LYM。</em></>}</h1>
      <p className="admin-intro">登录或创建账户后即可进入平台。支持邮箱或手机号码验证。</p>
      <div className="auth-tabs" role="tablist" aria-label="登录或注册">
        <button type="button" role="tab" aria-selected={mode === "sign-in"} className={mode === "sign-in" ? "active" : ""} onClick={() => setMode("sign-in")}>登录</button>
        <button type="button" role="tab" aria-selected={mode === "sign-up"} className={mode === "sign-up" ? "active" : ""} onClick={() => setMode("sign-up")}>注册</button>
      </div>
      <section className="auth-card">
        {mode === "sign-in" ? (
          <SignIn routing="hash" signUpUrl="/auth" forceRedirectUrl="/" />
        ) : (
          <SignUp routing="hash" signInUrl="/auth" forceRedirectUrl="/" />
        )}
      </section>
      <p className="auth-footnote">验证码用于确认账户归属。请勿向任何人提供验证码。</p>
      <a className="auth-home" href="/">返回平台首页</a>
    </main>
  );
}
