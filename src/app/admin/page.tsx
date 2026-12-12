import Link from "next/link";
import { hasAdminAccess } from "@/lib/admin-auth";

const modules = [
  { number: "01", title: "会员与账户管理", description: "查看会员状态、处理账户权限申请；任何状态变更均须记录操作人、依据与时间。", state: "服务端管理员验证" },
  { number: "02", title: "广告申请审核", description: "查看广告合作申请，记录审核意见，并执行通过或拒绝流程。", state: "服务端权限验证" },
  { number: "03", title: "平台运营总览", description: "查看会员数量、广告申请进度及平台活动摘要。", state: "受保护的管理接口" },
  { number: "04", title: "收入统计报表", description: "按币种与状态查看已核实的收入记录；报表不代表客户余额或可提现资金。", state: "仅统计 · 需核实支付" },
  { number: "05", title: "安全与审计日志", description: "追踪管理员操作、异常事件与权限变更；关键操作应有独立复核。", state: "审计记录" },
];

export default async function Admin() {
  const authorized = await hasAdminAccess();
  if (!authorized) {
    return <main className="wrap form-wrap admin-wrap">
      <nav className="admin-nav"><Link className="brand" href="/">LYM<span>全球平台</span></Link><span className="admin-label">受限管理区域</span></nav>
      <div className="eyebrow" style={{ marginTop: 58 }}>权限验证</div>
      <h1>管理员<br /><em>专属入口。</em></h1>
      <p className="admin-intro">此区域仅对经过服务端明确授权的管理员开放。普通用户登录不会自动获得管理员权限。</p>
      <div className="notice admin-warning"><strong>暂未授权访问</strong><span>如需管理权限，请由平台所有者通过安全的服务端授权流程配置。不得仅凭前端按钮或普通登录状态授予权限。</span></div>
      <p><Link href="/sign-in">前往登录</Link> · <Link href="/">返回平台首页</Link></p>
    </main>;
  }
  return <main className="wrap form-wrap admin-wrap">
    <nav className="admin-nav"><Link className="brand" href="/">LYM<span>全球平台</span></Link><span className="admin-label">管理后台</span></nav>
    <div className="eyebrow" style={{ marginTop: 58 }}>平台控制中心</div>
    <h1>运营管理<br /><em>控制台。</em></h1>
    <p className="admin-intro">集中管理平台运营、会员账户、广告审核、收入统计与安全审计。</p>
    <div className="notice">管理员身份已通过 Clerk 与服务端授权名单验证。</div>
    <div className="admin-modules">{modules.map((item) => <article className="admin-module" key={item.number}><div className="admin-module-top"><span>{item.number}</span><small>{item.state}</small></div><h2>{item.title}</h2><p>{item.description}</p></article>)}</div>
    <div className="admin-footer"><span>LYM GLOBAL · 内部运营管理</span><Link href="/">← 返回平台首页</Link></div>
  </main>;
}
