import Link from "next/link";

const features = [
  ["01", "全球品牌曝光", "面向全球访客展示品牌、产品与服务，逐步建立跨地区的数字展示入口。"],
  ["02", "广告位与推广", "提供首页横幅、精选展示卡与品牌赞助位，广告申请经审核后方可发布。"],
  ["03", "会员服务", "规划免费会员与付费会员服务，具体权益、价格及付款方式将在正式开放前明确公示。"],
  ["04", "账户与隐私", "支持账户安全、权限分级与必要的操作审计；不承诺无法实现的绝对匿名或绝对安全。"],
  ["05", "平台运营", "逐步建设广告申请管理、会员管理、收入报表及运营数据面板。"],
  ["06", "智能交易研发", "持续研发 AI 市场分析与交易辅助能力；真实资金交易须通过独立安全、合规与审计验收后才会开放。"],
];

export default function Home() {
  return <main>
    <nav className="nav wrap">
      <Link className="brand" href="/">LYM<span>全球平台</span></Link>
      <div className="navlinks"><a href="#services">平台服务</a><a href="#membership">会员服务</a><a href="#advertise">广告合作</a></div>
      <div className="navlinks"><Link href="/sign-in">登录</Link><Link className="nav-auth nav-auth-primary" href="/sign-up">立即注册</Link></div>
    </nav>
    <section className="hero wrap">
      <div className="eyebrow">LYM GLOBAL · 全球数字平台</div>
      <h1>连接全球机会，<br/><em>让价值被更多人看见。</em></h1>
      <p className="lead">LYM 致力于打造集品牌展示、广告合作、会员服务与智能技术研发于一体的全球数字平台。先建设稳定、透明、可持续运营的服务，再逐步开放更多功能。</p>
      <div className="actions"><a className="button primary" href="#advertise">申请广告合作</a><Link className="button secondary" href="/sign-up">创建账户</Link></div>
      <div className="hero-foot"><span>LYM GLOBAL 全球平台</span><span>安全优先 · 逐步开放</span></div>
    </section>
    <section id="services" className="section wrap">
      <div className="section-head"><div><div className="eyebrow">平台服务</div><h2>一个平台，<br/><em>多种增长机会。</em></h2></div><p>以广告业务和平台服务作为首阶段重点，建立清晰的申请、审核、展示与统计流程。所有尚未上线的功能都会明确标示，不把规划中的能力当作已完成服务。</p></div>
      <div className="feature-grid">{features.map(([n,t,d])=><article className="feature" key={n}><div className="number">{n}</div><h3>{t}</h3><p>{d}</p></article>)}</div>
    </section>
    <section id="membership" className="section wrap">
      <div className="section-head"><div><div className="eyebrow">会员服务</div><h2>按需求选择，<br/><em>权益清楚透明。</em></h2></div><p>会员体系正在规划中。正式收费前将公开价格、服务范围、续费与取消规则；目前不会向用户收取未公布的会员费用。</p></div>
      <div className="feature-grid">
        <article className="feature"><div className="number">免费方案</div><h3>基础会员</h3><p>浏览平台公开内容与广告合作信息。注册及账户功能以实际开放状态为准。</p></article>
        <article className="feature"><div className="number">进阶方案</div><h3>高级会员</h3><p>高级功能与具体权益尚待确定，开放前会清楚展示费用与服务条款。</p></article>
        <article className="feature"><div className="number">企业合作</div><h3>品牌合作</h3><p>为企业与品牌提供广告展示申请及合作洽谈入口，所有广告内容均须审核。</p></article>
      </div>
    </section>
    <section id="advertise" className="ad-section"><div className="wrap ad-inner"><div><div className="eyebrow">广告与商业合作</div><h2>让品牌走向世界，<br/><em>让合作创造价值。</em></h2><p>可申请首页横幅、精选展示卡与品牌赞助位。提交申请不代表自动通过，平台会审核广告内容与合作信息。</p><Link className="button primary" href="/advertise">提交广告申请 ↗</Link></div><div className="ad-preview"><div className="preview-label">广告展示位置</div><div className="slot large"><span>01 / 首页</span><strong>首页横幅广告位</strong></div><div className="slot-row"><div className="slot"><span>02 / 精选</span><strong>精选展示卡</strong></div><div className="slot"><span>03 / 合作</span><strong>品牌赞助专区</strong></div></div></div></div></section>
    <section className="section wrap"><div className="section-head"><div><div className="eyebrow">安全与规则</div><h2>权限清晰，<br/><em>记录可追溯。</em></h2></div><p>管理员权限独立授权，普通账户不会自动获得管理权限。涉及账户限制、资金或争议的操作必须有合法依据、复核流程与完整记录。平台不会提供任意没收用户资产的功能。</p></div></section>
    <footer className="footer wrap"><Link className="brand" href="/">LYM<span>全球平台</span></Link><span>© {new Date().getFullYear()} LYM Global 版权所有</span><span>广告与会员服务以正式公布条款为准</span></footer>
  </main>;
}
