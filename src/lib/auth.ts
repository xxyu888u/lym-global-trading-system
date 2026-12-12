import { betterAuth } from "better-auth";
import { username } from "better-auth/plugins";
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
  if (!apiKey || !from) throw new Error("邮箱验证服务尚未配置。");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [email], subject: "LYM 验证码", text: otp, html: `<div style="font-size:36px;font-weight:700;text-align:center">${otp}</div>` }),
  });
  if (!response.ok) throw new Error("Email provider rejected the request");
}

const googleOAuthConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  appName: "LYM Global",
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: ["https://lym-global-trading-system.vercel.app", "https://*.vercel.app"],
  emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 12 },
  socialProviders: googleOAuthConfigured ? {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    },
  } : {},
  rateLimit: { enabled: true, window: 60, max: 10, storage: "database" },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 12 },
  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: 30, usernameValidator: (value) => /^[A-Za-z0-9_]+$/.test(value) }),
    nextCookies(),
  ],
});
