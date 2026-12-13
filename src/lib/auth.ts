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
const authBaseURL = process.env.BETTER_AUTH_URL || (process.env.VERCEL_ENV === "production"
  ? "https://" + (process.env.VERCEL_PROJECT_PRODUCTION_URL || "lym-global-trading-system.vercel.app")
  : process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : undefined);
const trustedAuthOrigins = [
  authBaseURL,
  "https://lym-global-trading-system-li6902381-8583.vercel.app",
  ...(process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL ? ["https://" + process.env.VERCEL_URL] : []),
  ...(process.env.NODE_ENV !== "production" ? ["http://localhost:3000"] : []),
].filter((origin): origin is string => Boolean(origin));

export const auth = betterAuth({
  appName: "LYM Global",
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: authBaseURL,
  trustedOrigins: trustedAuthOrigins,
  emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 72 },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Enforce account status for BOTH supported login identifiers. Checking only
      // email sign-in would let a suspended account bypass the gate via username.
      if (ctx.path === "/sign-in/email" || ctx.path === "/sign-in/username") {
        const identifier = ctx.path === "/sign-in/email" ? ctx.body?.email : ctx.body?.username;
        if (typeof identifier === "string" && identifier.length <= 320) {
          const account = await pool.query(
            'SELECT u.status,mp.status AS profile_status FROM "user" u LEFT JOIN member_profiles mp ON mp.id=u.id WHERE lower(u.email)=lower($1) OR lower(COALESCE(u.username, \'\'))=lower($1) LIMIT 1',
            [identifier]
          );
          if (account.rowCount && (account.rows[0].status !== "active" ||
              (account.rows[0].profile_status && account.rows[0].profile_status !== "active"))) {
            throw new APIError("FORBIDDEN", { message: "此账号已被冻结或停用，无法登录。" });
          }
        }
        return;
      }
      if (ctx.path !== "/sign-up/email") return;
      const usernameValue = ctx.body?.username;
      if (typeof usernameValue !== "string" || !/^[A-Za-z0-9_]{3,30}$/.test(usernameValue)) {
        throw new APIError("BAD_REQUEST", { message: "用户名必须为3至30位字母、数字或下划线。" });
      }
      // Better Auth requires an email on its password-signup endpoint. Use a
      // reserved .invalid address generated server-side for username-only accounts.
      const normalizedUsername = usernameValue.toLowerCase();
      ctx.body.email = `${normalizedUsername}@no-email.lym.invalid`;
      ctx.body.name = typeof ctx.body.name === "string" && ctx.body.name.trim()
        ? ctx.body.name.trim()
        : usernameValue;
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
