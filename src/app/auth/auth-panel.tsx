"use client";

import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";

type Mode = "sign-in" | "sign-up";

export default function AuthPanel() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    if (!/^(?=.*[A-Za-z])(?=.*\d)[\x21-\x7E]{12,72}$/.test(password)) {
      setMessage("密码需为12–72位可见字符，并同时包含英文字母和数字。");
      setBusy(false);
      return;
    }
    try {
      const result = mode === "sign-up"
        ? await authClient.signUp.email({ email: email.trim(), name: name.trim() || username.trim(), username: username.trim(), password })
        : username.trim().includes("@")
          ? await authClient.signIn.email({ email: username.trim(), password })
          : await authClient.signIn.username({ username: username.trim(), password });
      if (result.error) throw new Error(result.error.message || "认证失败");
      window.location.assign("/api/auth/continue");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="wrap form-wrap auth-wrap">
      <div className="eyebrow">LYM GLOBAL / 安全账户入口</div>
      <h1>{mode === "sign-in" ? <>欢迎<em>回来。</em></> : <>加入<em>LYM。</em></>}</h1>
      <p className="admin-intro">使用用户名或邮箱登录。密码需为12–72位并包含字母和数字；注册需提供邮箱用于账户恢复。</p>
      <div className="auth-tabs" role="tablist" aria-label="登录或注册">
        <button type="button" role="tab" aria-selected={mode === "sign-in"} className={mode === "sign-in" ? "active" : ""} onClick={() => { setMode("sign-in"); setMessage(""); }}>登录</button>
        <button type="button" role="tab" aria-selected={mode === "sign-up"} className={mode === "sign-up" ? "active" : ""} onClick={() => { setMode("sign-up"); setMessage(""); }}>注册</button>
      </div>
      <section className="auth-card">
        <form className="form" onSubmit={submit}>
          {mode === "sign-up" && <label>显示名称<input autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder="请输入显示名称" maxLength={80} /></label>}
          <label>{mode === "sign-in" ? "用户名或邮箱" : "用户名"}<input required autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} placeholder={mode === "sign-in" ? "输入用户名或注册邮箱" : "3-30位字母、数字或下划线"} minLength={mode === "sign-up" ? 3 : 1} maxLength={mode === "sign-up" ? 30 : 320} pattern={mode === "sign-up" ? "[A-Za-z0-9_]+" : undefined} /></label>
          {mode === "sign-up" && <label>邮箱（用于账户恢复）<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" /></label>}
          <label>密码<input required type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="12–72位，字母＋数字，可含特殊字符" minLength={12} maxLength={72} /></label>
          <button className="button primary" type="submit" disabled={busy}>{busy ? "请稍候…" : mode === "sign-in" ? "登录" : "创建账户"}</button>
        </form>
        {message && <p className="auth-message" role="status">{message}</p>}
      </section>
      <p className="auth-footnote">密码通过 Better Auth 安全哈希保存，不以明文存储。人脸识别功能尚未接入；不会在未完成隐私评估和活体检测前采集人脸数据。</p>
      <a className="auth-home" href="/">返回平台首页</a>
    </main>
  );
}
