import Link from "next/link";
export default function SignInPage() {
  return <main className="wrap form-wrap">
    <div className="eyebrow">LYM 全球平台 / 账户</div>
    <h1>账户<em>登录。</em></h1>
    <p className="admin-intro">邮箱与手机号登录正在进行服务验证，正式开放后即可使用。当前请先返回平台浏览公开内容。</p>
    <div className="notice">账户认证尚未开放；请勿向任何人提供密码或验证码。</div>
    <p><Link href="/sign-up">还没有账户？注册说明</Link> · <Link href="/">返回平台首页</Link></p>
  </main>;
}
