import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { hasAdminAccess } from "@/lib/admin-auth";
import LogoutButton from "./logout-button";

const items = [
  { number: "01", title: "广告合作", description: "查看平台广告合作信息，提交品牌展示申请。", href: "/advertise", action: "进入广告合作" },
  { number: "02", title: "会员服务", description: "了解会员服务与权益。正式收费项目以平台公告为准。", href: "/#membership", action: "查看会员服务" },
  { number: "03", title: "平台服务", description: "了解 LYM 当前开放的服务与平台规则。", href: "/#services", action: "查看平台服务" },
];

export default async function DashboardPage() {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) redirect("/auth?next=/dashboard");
  const isAdmin = await hasAdminAccess();
  const displayName = session.user.name || session.user.email || "LYM 用户";

  return <main className="dashboard-page">
    <header className="dashboard-header">
      <Link className="brand" href="/">LYM<span>用户中心</span></Link>
      <div className="dashboard-header-actions">
        <span className="dashboard-user">{displayName}</span>
        <LogoutButton />
      </div>
    </header>
    <section className="dashboard-hero">
      <div className="eyebrow">LYM GLOBAL / MEMBER CENTER</div>
      <h1>欢迎回来，<em>{displayName}</em></h1>
      <p>这里是你的 LYM 用户中心。你可以从这里进入平台服务、广告合作与账户相关功能。</p>
      <div className="dashboard-status"><span className="status-dot" />账户已登录 <span>·</span> 基础用户空间</div>
    </section>
    <section className="dashboard-content">
      <div className="dashboard-section-title"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>平台工作台</h2></div><span>LYM GLOBAL</span></div>
      <div className="dashboard-grid">
        {items.map(item => <article className="dashboard-card" key={item.number}>
          <div className="dashboard-card-number">{item.number}</div>
          <h3>{item.title}</h3>
          <p>{item.description}</p>
          <Link href={item.href}>{item.action} ↗</Link>
        </article>)}
        {isAdmin && <article className="dashboard-card dashboard-admin-card">
          <div className="dashboard-card-number">ADMIN</div>
          <h3>管理控制台</h3>
          <p>进入受权限控制的运营管理区域。只有获得服务端授权的管理员才能访问。</p>
          <Link href="/admin">进入管理控制台 ↗</Link>
        </article>}
      </div>
    </section>
    <footer className="dashboard-footer"><Link href="/">LYM 全球平台</Link><span>安全优先 · 权限分级 · 操作可追溯</span><Link href="/advertise">广告合作</Link></footer>
  </main>;
}
