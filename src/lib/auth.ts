import { betterAuth } from "better-auth";
import { username } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 5_000,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
});

const googleOAuthConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  appName: "LYM Global",
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: ["https://lym-global-trading-system.vercel.app", "https://*.vercel.app"],
  emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 72 },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email") {
        const email = ctx.body?.email;
        if (typeof email === "string" && email.length <= 320) {
          const account = await pool.query('SELECT status FROM "user" WHERE lower(email)=lower($1) LIMIT 1', [email]);
          if (["deleted", "suspended"].includes(account.rows[0]?.status)) {
            throw new APIError("FORBIDDEN", { message: "此账号已被冻结或停用，无法登录。" });
          }
        }
        return;
      }
      if (ctx.path !== "/sign-up/email") return;
      const password = ctx.body?.password;
      if (typeof password !== "string" || !/^(?=.*[A-Za-z])(?=.*\d)[\x21-\x7E]{12,72}$/.test(password)) {
        throw new APIError("BAD_REQUEST", { message: "密码必须为12至72位，并同时包含英文字母和数字。" });
      }
    }),
  },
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
