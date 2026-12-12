import Link from "next/link";
export default function SignUpPage() {
  return <main className="wrap form-wrap">
    <div className="eyebrow">LYM 全球平台 / 账户</div>
    <h1>创建<em>账户。</em></h1>
    <p className="admin-intro">平台计划同时支持邮箱与手机号注册。认证服务完成验证后开放注册，目前尚不能创建真实账户。</p>
    <div className="notice">我们不会要求你在聊天或非官方渠道发送密码、验证码或密钥。</div>
    <p><Link href="/sign-in">已有账户？登录说明</Link> · <Link href="/">返回平台首页</Link></p>
  </main>;
}
