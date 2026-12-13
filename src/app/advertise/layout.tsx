import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "广告合作与品牌推广申请",
  description: "申请 LYM 全球平台首页横幅、精选展示卡与品牌赞助展示位，标准挂牌价 US$200/广告位/月。提交需求后由平台审核并确认档期。",
  alternates: { canonical: "/advertise" },
  openGraph: {
    title: "LYM 广告合作与品牌推广",
    description: "申请首页横幅、精选展示卡与品牌赞助展示位。",
    url: "https://lym-global-trading-system-li6902381-8583.vercel.app/advertise",
    type: "website"
  }
};
export default function AdvertiseLayout({children}:{children:React.ReactNode}) { return children; }
