import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { resolveAccountRole } from "@/lib/account-role";
import LogoutButton from "./logout-button";

const tierNames = { daily: "每日会员", monthly: "月度会员", yearly: "年度会员", lifetime: "永久会员" } as const;

export default async function DashboardPage() {
  const session = await auth.api.getSession({ headers: headers() });
  if (!session?.user) redirect("/auth?next=/dashboard");
  const { role, membershipTier } = await resolveAccountRole(session.user.id);
  const displayName = session.user.name || session.user.email || "LYM 用户";
  const roleNames = { founder: "创始人 / ROOT OWNER", admin: "平台管理员", member: tierNames[membershipTier || "daily"], user: "普通用户" } as const;
  const roleDescriptions = {
    founder: "最高权限工作区。可查看运营管理、安全风险报告、权限与审计信息；敏感处置仍按创始人审批流程执行。",
    admin: "管理员工作区。仅开放已授权的管理功能，不能更改创始人权限或自行批准自己的操作。",
    member: "会员工作区。会员权益以服务器核验的有效订阅为准，会员身份不附带管理权限。",
    user: "普通用户工作区。可使用当前已开放的基础平台功能，并查看会员服务。",
  } as const;

  return <main className="dashboard-page">
    <header className="dashboard-header">
      <Link className="brand" href="/">LYM<span>全球交易系统</span></Link>
      <div className="dashboard-header-actions"><span className="dashboard-user">{displayName}</span><LogoutButton /></div>
    </header>
    <section className="dashboard-hero">
      <div className="eyebrow">LYM GLOBAL / PERSONAL WORKSPACE</div>
      <h1>欢迎回来，<em>{displayName}</em></h1>
      <p>{roleDescriptions[role]}</p>
      <div className="dashboard-status"><span className="status-dot" />身份已验证 <span>·</span> {roleNames[role]}</div>
    </section>
    <section className="dashboard-content">
      <div className="dashboard-section-title"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>{role === "founder" ? "创始人控制中心" : role === "admin" ? "管理员工作台" : role === "member" ? "会员工作台" : "普通用户工作台"}</h2></div><span>LYM GLOBAL</span></div>
      <div className="dashboard-grid">
        {role === "founder" && <>
          <article className="dashboard-card dashboard-admin-card"><div className="dashboard-card-number">ROOT</div><h3>创始人管理控制台</h3><p>查看平台运营、用户管理、管理员权限和审计记录。</p><Link href="/admin">进入最高管理控制台 ↗</Link></article>
          <article className="dashboard-card"><div className="dashboard-card-number">RISK</div><h3>风险审批中心</h3><p>风险案件与冻结建议应先上报创始人，未经明确批准不得执行平台自主冻结。</p><span>风险审批模块尚在建设</span></article>
        </>}
        {role === "admin" && <article className="dashboard-card dashboard-admin-card"><div className="dashboard-card-number">ADMIN</div><h3>管理控制台</h3><p>进入已授权的运营管理区域，所有操作均须遵守权限和审计规则。</p><Link href="/admin">进入管理控制台 ↗</Link></article>}
        {role === "member" && <article className="dashboard-card"><div className="dashboard-card-number">VIP</div><h3>{tierNames[membershipTier || "daily"]}权益</h3><p>当前会员资格已由服务器核验。具体可用功能以已开放的服务为准。</p><Link href="/#membership">查看会员服务 ↗</Link></article>}
        {role === "user" && <article className="dashboard-card"><div className="dashboard-card-number">BASIC</div><h3>基础账户</h3><p>你当前是普通用户。可查看平台介绍和会员方案，升级权益需完成真实支付并经服务器核验。</p><Link href="/#membership">查看会员方案 ↗</Link></article>}
        <article className="dashboard-card"><div className="dashboard-card-number">ACCOUNT</div><h3>账户资料</h3><p>当前登录账户：{session.user.email || session.user.id}</p><p>显示名称：{displayName}</p></article>
        <article className="dashboard-card"><div className="dashboard-card-number">ADS</div><h3>广告合作</h3><p>查看平台广告合作信息并提交展示申请。</p><Link href="/advertise">进入广告合作 ↗</Link></article>
      </div>
    </section>
    <footer className="dashboard-footer"><Link href="/">LYM 全球交易系统</Link><span>身份服务端核验 · 权限分级 · 操作可追溯</span><Link href="/advertise">广告合作</Link></footer>
  </main>;
}
