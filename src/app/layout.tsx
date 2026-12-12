import type { Metadata } from "next";
import { AuthProvider } from "@/components/clerk-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "LYM 全球平台｜广告合作、会员服务与智能技术",
  description: "LYM 全球数字平台，提供品牌展示、广告合作、会员服务与智能技术研发。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body><AuthProvider>{children}</AuthProvider></body></html>;
}
