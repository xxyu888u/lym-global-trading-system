import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: ["/", "/advertise", "/en", "/en/advertise"], disallow: ["/admin", "/dashboard", "/api", "/auth", "/login", "/register", "/sign-in", "/sign-up", "/market"] },
      { userAgent: "Googlebot", allow: ["/", "/advertise"], disallow: ["/admin", "/dashboard", "/api", "/auth", "/login", "/register", "/market"] }
    ],
    sitemap: "https://lym-global-trading-system-li6902381-8583.vercel.app/sitemap.xml",
    host: "https://lym-global-trading-system-li6902381-8583.vercel.app"
  };
}
