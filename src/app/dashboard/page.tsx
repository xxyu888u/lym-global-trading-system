import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { resolveAccountRole } from "@/lib/account-role";
import LogoutButton from "./logout-button";
export const metadata: Metadata = { title: "用户工作台", robots: { index: false, follow: false } };


const tierNames = { daily: "每日会员", monthly: "月度会员", yearly: "年度会员", lifetime: "永久会员" } as const;
const plans = [
  { name: "每日会员", price: "$50", period: "/天", detail: "短期体验会员权益" },
  { name: "月度会员", price: "$250", period: "/月", detail: "适合持续使用" },
  { name: "年度会员", price: "$888", period: "/年", detail: "长期使用方案" },
  { name: "永久会员", price: "$2,000", period: "一次性", detail: "永久会员资格，按正式条款执行" },
];

export default async function DashboardPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/auth?next=/dashboard");
  const { role, membershipTier } = await resolveAccountRole(session.user.id);
  const displayName = session.user.name || session.user.email || "LYM 用户";
  const roleNames = { founder: "创始人 / 最高权限", ai_manager: "唯一 AI 管理身份", admin: "平台管理员", member: tierNames[membershipTier || "daily"], user: "普通用户" } as const;
  const roleDescriptions = {
    founder: "创始人完整工作区：永久享有全部会员用户权益，同时拥有最高级别平台管理功能。涉及风险处置的敏感操作仍须经过明确审批并留存审计。",
    ai_manager: "LYM 唯一 AI 管理工作区。负责风险监控与证据上报，不得审批自己提交的案件。",
    admin: "普通管理员身份不再开放独立管理网页；请使用已授权的日常用户工作台。",
    member: "会员工作区。会员权益由服务器核验；会员身份不附带管理员权限。",
    user: "普通用户工作区。可使用当前已开放的基础服务，并查看会员方案。",
  } as const;

  return <main className="dashboard-page">
    <header className="dashboard-header">
      <Link className="brand" href="/">LYM<span>全球交易系统</span></Link>
      <nav className="workspace-nav"><Link href="/dashboard">工作台</Link><Link href="/#services">平台功能</Link><Link href="/#membership">会员价格</Link><Link href="/advertise">广告合作</Link></nav>
      <div className="dashboard-header-actions"><span className="dashboard-user">{displayName}</span><LogoutButton /></div>
    </header>
    <section className="dashboard-hero">
      <div className="eyebrow">LYM GLOBAL / PERSONAL WORKSPACE</div>
      <h1>欢迎回来，<em>{displayName}</em></h1>
      <p>{roleDescriptions[role]}</p>
      <div className="dashboard-status"><span className="status-dot" />身份已验证 <span>·</span> {roleNames[role]} {role === "founder" && <><span>·</span> 永久会员权益：已包含</>} <span>·</span> 登录状态有效期按账户安全策略管理</div>
    </section>
    <section className="dashboard-content">
      <div className="dashboard-section-title"><div><div className="eyebrow">ONE LOGIN, CONNECTED WORKSPACE</div><h2>功能导航</h2></div><span>点击已开放功能直接进入</span></div>
      <div className="dashboard-grid">
        {role === "founder" && <article className="dashboard-card dashboard-admin-card"><div className="dashboard-card-number">ROOT</div><h3>创始人完整控制台</h3><p>永久会员全部权益 + 最高级别管理员功能：平台运营、用户管理、管理员任免与审计记录。</p><Link href="/admin">进入最高管理控制台 ↗</Link></article>}
        {role === "ai_manager" && <article className="dashboard-card dashboard-admin-card"><div className="dashboard-card-number">AI OPS</div><h3>AI 管理工作区</h3><p>唯一 AI 管理身份负责风险监控、证据整理和案件上报。</p><Link href="/ai-management">进入 AI 管理工作区 ↗</Link></article>}
        <article className="dashboard-card"><div className="dashboard-card-number">ACCOUNT</div><h3>账户资料</h3><p>查看当前登录账户与身份状态。</p><span>{displayName}</span></article>
        <article className="dashboard-card"><div className="dashboard-card-number">ADS</div><h3>广告合作申请</h3><p>提交首页横幅、精选展示卡或品牌赞助位申请。</p><Link href="/advertise">打开广告合作 ↗</Link></article>
        <article className="dashboard-card"><div className="dashboard-card-number">MEMBERSHIP</div><h3>会员中心</h3><p>{role === "founder" ? "创始人永久享有全部会员等级权益，无需购买或续费。" : "查看等级、价格、权益差异与会员规则。"}</p><Link href="/#membership">查看会员方案 ↗</Link></article>
        <article className="dashboard-card"><div className="dashboard-card-number">RISK & SECURITY</div><h3>安全与风险规则</h3><p>风险处置须有证据、审计与独立复核；平台冻结须经创始人明确批准。</p><span>规则说明</span></article>
        <article className="dashboard-card"><div className="dashboard-card-number">MARKET TERMINAL</div><h3>实时行情分析终端</h3><p>连接真实交易所行情，查看实时价格、K线、盘口、成交量与技术指标；数据异常时自动停止分析。</p><Link href="/market">进入实时分析终端 ↗</Link></article>
        <article className="dashboard-card"><div className="dashboard-card-number">POLYMARKET INTELLIGENCE</div><h3>预测市场情报终端</h3><p>公开 YES/NO 概率、市场搜索、历史价格、赔率异动提醒、公开大额成交与持有人数据。</p><Link href="/market/polymarket">进入预测市场终端 ↗</Link></article>
        <article className="dashboard-card"><div className="dashboard-card-number">P2P / CHAT</div><h3>点对点交易与加密聊天</h3><p>交易撮合、端到端加密聊天及纠纷流程仍在开发与合规验收中。</p><span>研发中 · 真实资金交易关闭</span></article>
        <article className="dashboard-card"><div className="dashboard-card-number">ASSETS</div><h3>资产与资金中心</h3><p>充值、提现、托管和资金转移功能尚未开放，不会收取未启用的费用。</p><span>安全审计前暂未开放</span></article>
      </div>
    </section>
    <section className="dashboard-content membership-section" id="membership">
      <div className="dashboard-section-title"><div><div className="eyebrow">MEMBERSHIP PLANS</div><h2>会员价格与专属优势</h2></div><span>当前公布价格</span></div>
      <div className="dashboard-grid membership-grid">{plans.map(plan=><article className="dashboard-card price-card" key={plan.name}><div className="dashboard-card-number">{plan.name}</div><h3>{plan.price}<small>{plan.period}</small></h3><p>{plan.detail}</p><span>会员身份以支付成功及服务器权益记录为准</span></article>)}</div>
      <div className="membership-compare">
        <h3>普通用户与会员权益对比</h3>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>功能与权益</th><th>普通用户</th><th>会员</th></tr></thead><tbody>
          <tr><td>基础账户与已开放页面</td><td>可用</td><td>可用</td></tr>
          <tr><td>会员专属身份标识</td><td>无</td><td>规划权益</td></tr>
          <tr><td>新功能优先体验资格</td><td>按公开开放节奏</td><td>优先邀请体验（规划）</td></tr>
          <tr><td>会员专属活动与优惠</td><td>不包含</td><td>规划权益</td></tr>
          <tr><td>专属客服通道</td><td>基础支持</td><td>规划权益，开通后公布服务时间</td></tr>
          <tr><td>管理员权限、资金冻结或资产处置权</td><td>无</td><td>无，会员不等于管理员</td></tr>
        </tbody></table></div>
        <p className="membership-disclaimer">说明：价格沿用平台当前公布方案。会员专属标识、优先体验、活动优惠及专属客服属于规划权益，相关服务正式上线前不会视为已交付。当前尚未接通会员收款与自动开通流程；请勿向个人账户转账购买。会员不保证投资收益，也不代表真实资金交易已开放。</p>
      </div>
    </section>
    <footer className="dashboard-footer"><Link href="/">LYM 全球交易系统</Link><span>单次登录 · 服务端身份核验 · 权限分级 · 操作可追溯</span><Link href="/advertise">广告合作</Link></footer>
  </main>;
}
