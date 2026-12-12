import { betterAuth } from "better-auth";
import { emailOTP, phoneNumber } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 5_000,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
});

async function sendEmailOtp(email: string, otp: string, purpose: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) throw new Error("邮箱验证码服务尚未配置：请先接入邮件服务并设置发件地址。");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "LYM 全球平台安全验证码",
      text: `LYM 全球平台\n\n你的${purpose === "sign-in" ? "登录" : "账户"}验证码：${otp}\n\n验证码 5 分钟内有效。请勿向任何人透露。若非本人操作，请忽略此邮件。`,\n      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#172033"><h2 style="margin:0 0 18px">LYM 全球平台</h2><p>你的${purpose === "sign-in" ? "登录" : "账户"}验证码是：</p><div style="margin:24px 0;padding:18px;background:#f2f5f9;border-radius:12px;text-align:center;font-size:34px;font-weight:700;letter-spacing:10px;color:#14213d">${otp}</div><p>验证码 <strong>5 分钟</strong>内有效，请勿向任何人透露。</p><p style="color:#687386;font-size:13px">若非本人操作，请忽略此邮件。</p></div>`,
    }),
  });
  if (!response.ok) throw new Error("Email OTP provider rejected the request");
}

async function sendSmsOtp(phone: string, otp: string) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) throw new Error("SMS OTP delivery is not configured");
  const credentials = Buffer.from(`${sid}:${token}`).toString("base64");
  const body = new URLSearchParams({ To: phone, From: from, Body: `LYM 安全验证码：${otp}。5 分钟内有效，请勿向任何人透露。` });
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error("SMS OTP provider rejected the request");
}

export const auth = betterAuth({
  appName: "LYM Global",
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: ["https://lym-global-trading-system.vercel.app", "https://*.vercel.app"],
  emailAndPassword: { enabled: false },
  rateLimit: { enabled: true, window: 60, max: 10, storage: "database" },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 12 },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 300,
      allowedAttempts: 3,
      storeOTP: "encrypted",
      async sendVerificationOTP({ email, otp, type }) {
        await sendEmailOtp(email, otp, type);
      },
    }),
    phoneNumber({
      otpLength: 6,
      expiresIn: 300,
      allowedAttempts: 3,
      requireVerification: true,
      async sendOTP({ phoneNumber: phone, code }) {
        await sendSmsOtp(phone, code);
      },
      signUpOnVerification: {
        getTempEmail: (phone) => `${phone.replace(/\D/g, "")}@phone.lym.invalid`,
        getTempName: (phone) => phone,
      },
    }),
    nextCookies(),
  ],
});
