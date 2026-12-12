"use client";

import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";

type Channel = "email" | "phone";
type Mode = "sign-in" | "sign-up";

export default function AuthPanel() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [channel, setChannel] = useState<Channel>("email");
  const [identity, setIdentity] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function signInWithGoogle() {
    setBusy(true);
    setMessage("");
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/",
      });
      if (result.error) throw new Error(result.error.message || "Google 登录暂不可用");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google 登录暂不可用，请稍后再试。");
      setBusy(false);
    }
  }

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (channel === "email") {
        const result = await authClient.emailOtp.sendVerificationOtp({
          email: identity.trim(),
          type: "sign-in",
        });
        if (result.error) throw new Error(result.error.message || "验证码发送失败");
      } else {
        const result = await authClient.phoneNumber.sendOtp({
          phoneNumber: identity.trim(),
        });
        if (result.error) throw new Error(result.error.message || "验证码发送失败");
      }
      setSent(true);
      setMessage("验证码已发送，请检查邮箱或短信。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "暂时无法发送验证码，请稍后再试。");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (channel === "email") {
        const result = await authClient.signIn.emailOtp({
          email: identity.trim(),
          otp: code.trim(),
          name: mode === "sign-up" ? name.trim() : undefined,
        });
        if (result.error) throw new Error(result.error.message || "验证码不正确");
      } else {
        const result = await authClient.phoneNumber.verify({
          phoneNumber: identity.trim(),
          code: code.trim(),
        });
        if (result.error) throw new Error(result.error.message || "验证码不正确");
      }
      window.location.assign("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "验证失败，请重新检查验证码。");
    } finally {
      setBusy(false);
    }
  }

  function resetChannel(next: Channel) {
    setChannel(next);
    setIdentity("");
    setCode("");
    setSent(false);
    setMessage("");
  }

  return (
    <main className="wrap form-wrap auth-wrap">
      <div className="eyebrow">LYM GLOBAL / 安全账户入口</div>
      <h1>{mode === "sign-in" ? <>欢迎<em>回来。</em></> : <>加入<em>LYM。</em></>}</h1>
      <p className="admin-intro">一个入口完成登录或注册。支持 Google、全球手机号（含国家区号）与邮箱验证码。</p>
      <div className="auth-tabs" role="tablist" aria-label="登录或注册">
        <button type="button" role="tab" aria-selected={mode === "sign-in"} className={mode === "sign-in" ? "active" : ""} onClick={() => { setMode("sign-in"); setSent(false); setCode(""); setMessage(""); }}>登录</button>
        <button type="button" role="tab" aria-selected={mode === "sign-up"} className={mode === "sign-up" ? "active" : ""} onClick={() => { setMode("sign-up"); setSent(false); setCode(""); setMessage(""); }}>注册</button>
      </div>
      <button className="button secondary" type="button" onClick={signInWithGoogle} disabled={busy} style={{ width: "100%", marginBottom: 16 }}>
        {busy ? "正在连接…" : "使用 Google 账号继续"}
      </button>
      <div className="auth-tabs" role="tablist" aria-label="验证方式">
        <button type="button" role="tab" aria-selected={channel === "email"} className={channel === "email" ? "active" : ""} onClick={() => resetChannel("email")}>邮箱</button>
        <button type="button" role="tab" aria-selected={channel === "phone"} className={channel === "phone" ? "active" : ""} onClick={() => resetChannel("phone")}>手机号</button>
      </div>
      <section className="auth-card">
        <form className="form" onSubmit={sent ? verifyCode : sendCode}>
          {mode === "sign-up" && channel === "email" && <label>称呼<input autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder="请输入称呼" maxLength={80} /></label>}
          <label>{channel === "email" ? "邮箱地址" : "手机号码（含国家区号）"}
            <input required type={channel === "email" ? "email" : "tel"} autoComplete={channel === "email" ? "email" : "tel"} value={identity} onChange={e => setIdentity(e.target.value)} placeholder={channel === "email" ? "name@example.com" : "+886912345678"} />
          </label>
          {sent && <label>验证码<input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} placeholder="输入收到的验证码" maxLength={8} /></label>}
          <button className="button primary" type="submit" disabled={busy}>{busy ? "请稍候…" : sent ? "验证并进入平台" : "发送验证码"}</button>
          {sent && <button className="button secondary" type="button" disabled={busy} onClick={() => { setSent(false); setCode(""); setMessage(""); }}>更换账号</button>}
        </form>
        {message && <p className="auth-message" role="status">{message}</p>}
      </section>
      <p className="auth-footnote">验证码有时效并限制尝试次数。请勿向任何人透露验证码。账户数据由 LYM 自有 PostgreSQL 数据库管理。</p>
      <a className="auth-home" href="/">返回平台首页</a>
    </main>
  );
}
