import type { Metadata } from "next";
import "./globals.css";
import { headers } from "next/headers";

const siteUrl = "https://lym-global-trading-system.vercel.app";
const siteDescription = "LYM 全球数字平台，提供品牌展示、广告合作、会员服务与公开市场数据工具。";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "LYM 全球交易系统｜全球市场数据与商业合作平台",
    template: "%s｜LYM 全球交易系统",
  },
  description: siteDescription,
  applicationName: "LYM Global",
  keywords: ["LYM", "全球市场数据", "预测市场", "Polymarket 行情", "品牌广告合作", "会员服务"],
  alternates: { canonical: "/", languages: { "zh-CN": "/", "en-US": "/en" } },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "LYM 全球交易系统",
    title: "LYM 全球交易系统｜全球市场数据与商业合作平台",
    description: siteDescription,
    locale: "zh_CN",
  },
  twitter: {
    card: "summary",
    title: "LYM 全球交易系统",
    description: siteDescription,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = (await headers()).get("x-locale") === "en" ? "en" : "zh-CN";
  return <html lang={locale}><body>{children}</body></html>;
}
