import type { Metadata } from "next";
import { hasAdminAccess } from "@/lib/admin-auth";
import AdminConsole from "./admin-console";
export const metadata: Metadata = { title: "管理控制台", robots: { index: false, follow: false } };

export default async function Admin(){
 const authorized=await hasAdminAccess();
 if(!authorized) return <main className="wrap form-wrap admin-wrap">
  <nav className="admin-nav"><a className="brand" href="/">LYM<span>全球平台</span></a><span className="admin-label">受限管理区域</span></nav>
  <div className="eyebrow" style={{marginTop:58}}>权限验证</div><h1>管理员<br/><em>专属入口。</em></h1>
  <p className="admin-intro">此区域仅对经过服务端明确授权的管理员开放。普通用户登录不会自动获得管理员权限。</p>
  <div className="notice admin-warning"><strong>暂未授权访问</strong><span>管理员身份由平台所有者通过服务端用户 ID 白名单授权；权限变更必须留存审计记录。</span></div>
  <p><a href="/auth">前往登录</a> · <a href="/">返回平台首页</a></p>
 </main>;
 return <AdminConsole/>;
}
