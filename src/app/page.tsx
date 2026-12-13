import Link from "next/link";

const features = [
  ["01", "全球品牌曝光", "面向全球访客展示品牌、产品与服务，逐步建立跨地区的数字展示入口。"],
  ["02", "广告位与推广", "提供首页横幅、精选展示卡与品牌赞助位，广告申请经审核后方可发布。"],
  ["03", "会员服务", "提供免费账户与分级会员方案，会员价格及权益公开展示。"],
  ["04", "账户与隐私", "支持账户安全、权限分级与必要的操作审计；不承诺无法实现的绝对匿名或绝对安全。"],
  ["05", "平台运营", "逐步建设广告申请管理、会员管理、收入报表及运营数据面板。"],
  ["06", "智能交易研发", "持续研发 AI 市场分析与交易辅助能力；真实资金交易须通过独立安全、合规与审计验收后才会开放。"],
];

const plans = [
  { name: "每日会员", price: "$50", period: "/天", detail: "适合短期体验会员服务", code: "DAILY" },
  { name: "月度会员", price: "$250", period: "/月", detail: "按月使用会员服务", code: "MONTHLY" },
  { name: "年度会员", price: "$888", period: "/年", detail: "全年会员服务", code: "YEARLY" },
  { name: "永久会员", price: "$2,000", period: "一次性", detail: "永久会员资格（以服务条款为准）", code: "LIFETIME" },
];

export default function Home() {
  const structuredData = { "@context": "https://schema.org", "@type": "WebSite", name: "LYM 全球交易系统", alternateName: "LYM Global", url: "https://lym-global-trading-system-li6902381-8583.vercel.app", description: "LYM 全球数字平台，提供品牌展示、广告合作、会员服务与公开市场数据工具。", inLanguage: "zh-CN" };
  return <main>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
    <nav className="nav wrap">
      <Link className="brand" href="/">LYM<span>全球交易系统</span></Link>
      <div className="navlinks"><a href="#services">平台服务</a><a href="#membership">会员服务</a><a href="#advertise">广告合作</a></div>
      <div className="navlinks"><Link href="/en">EN</Link><Link className="nav-auth nav-auth-primary" href="/auth">登录 / 注册</Link></div>
    </nav>
    <section className="hero wrap">
      <div className="eyebrow">LYM GLOBAL TRADING SYSTEM</div>
      <h1>连接全球市场，<br/><em>洞察每一次机会。</em></h1>
      <p className="lead">LYM 全球数字平台提供品牌展示、广告合作、会员服务与市场数据工具。平台功能按阶段开放，实际可用能力以页面说明为准。</p>
      <div className="actions"><Link className="button primary" href="/auth">登录 / 注册</Link><Link className="button secondary" href="/advertise">申请广告合作</Link></div>
      <div className="hero-foot"><span>LYM GLOBAL TRADING SYSTEM</span><span>安全优先 · 透明运营 · 逐步开放</span></div>
    </section>
    <section id="services" className="section wrap">
      <div className="section-head"><div><div className="eyebrow">平台服务</div><h2>一个平台，<br/><em>连接全球商业机会。</em></h2></div><p>行情、交易辅助、AI 分析与资产中心将分阶段开放。未上线功能不会标示为已经可用。</p></div>
      <div className="feature-grid">{features.map(([n,t,d])=><article className="feature" key={n}><div className="number">{n}</div><h3>{t}</h3><p>{d}</p></article>)}</div>
    </section>
    <section id="membership" className="section wrap">
      <div className="section-head"><div><div className="eyebrow">会员服务</div><h2>选择适合你的<br/><em>会员方案。</em></h2></div><p>以下为公布的会员定价。购买前应先查看具体权益、支付方式、退款与续费规则。当前页面展示价格不代表支付功能已经开通。</p></div>
      <div className="feature-grid">
        {plans.map(plan=><article className="feature" key={plan.code}><div className="number">{plan.name}</div><h3>{plan.price}<span style={{fontSize:14,color:"var(--muted)"}}>{plan.period}</span></h3><p>{plan.detail}</p><Link className="button secondary" href="/auth">登录后查看会员服务</Link></article>)}
      </div>
      <p className="admin-intro" style={{marginTop:24}}>免费用户可使用有限的基础功能。会员权限须在支付成功并经服务器核验后开通；目前请勿将页面标价理解为已开通在线收款。</p>
    </section>
    <section id="advertise" className="ad-section"><div className="wrap ad-inner"><div><div className="eyebrow">广告与商业合作</div><h2>让品牌走向世界，<br/><em>让合作创造价值。</em></h2><p>申请首页横幅、精选展示卡与品牌赞助位。无需先注册账号，提交需求后由平台审核并联系报价。</p><Link className="button primary" href="/advertise">免费申请广告合作 ↗</Link></div><div className="ad-preview"><div className="preview-label">广告展示位置</div><div className="slot large"><span>01 / 首页</span><strong>首页横幅广告位</strong></div><div className="slot-row"><div className="slot"><span>02 / 精选</span><strong>精选展示卡</strong></div><div className="slot"><span>03 / 合作</span><strong>品牌赞助专区</strong></div></div></div></div></section>
    <section className="section wrap"><div className="section-head"><div><div className="eyebrow">安全与规则</div><h2>权限清晰，<br/><em>记录可追溯。</em></h2></div><p>管理员权限独立授权，普通账户不会自动获得管理员权限。涉及账户限制、资金或争议的操作必须有合法依据、复核流程与完整记录。真实资金交易仅在完成安全、合规与独立审计后开放。</p></div></section>
    <footer className="footer wrap"><Link className="brand" href="/">LYM<span>全球交易系统</span></Link><span>© {new Date().getFullYear()} LYM Global 版权所有</span><span>会员服务以正式公布条款为准</span></footer>
  </main>;
}
