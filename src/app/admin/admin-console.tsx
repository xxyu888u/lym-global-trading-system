"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
type M={id:string;email:string;display_name:string;role:string;status:string;created_at:string};
type A={id:string;company_name:string;contact_email:string;placement:string;message:string;status:string;created_at:string};
type E={id:string;actor_user_id:string|null;event_type:string;subject_id:string|null;metadata:unknown;created_at:string};
type O={members:{status:string;count:number}[];advertisingInquiries:{status:string;count:number}[];revenueReportingOnly:{currency:string;status:string;entries:number;amount_minor:string}[];note:string};
async function api<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,{...init,headers:{"Content-Type":"application/json",...(init?.headers||{})},cache:"no-store"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"请求失败");return d as T}
const dt=(s:string)=>new Date(s).toLocaleString("zh-CN",{hour12:false});
export default function AdminConsole(){
 const [o,setO]=useState<O|null>(null),[members,setMembers]=useState<M[]>([]),[ads,setAds]=useState<A[]>([]),[events,setEvents]=useState<E[]>([]);
 const [tab,setTab]=useState("pending"),[busy,setBusy]=useState(""),[error,setError]=useState(""),[message,setMessage]=useState("");
 const load=useCallback(async()=>{setError("");try{const [x,m,a,e]=await Promise.all([api<O>("/api/admin/overview"),api<{members:M[]}>("/api/admin/members?limit=100"),api<{inquiries:A[]}>("/api/admin/ads"),api<{events:E[]}>("/api/admin/audit?limit=50")]);setO(x);setMembers(m.members);setAds(a.inquiries);setEvents(e.events)}catch(e){setError(e instanceof Error?e.message:"加载失败")}},[]);
 useEffect(()=>{void load()},[load]);
 async function mutate(id:string,url:string,status:string,confirmText:string){if(!window.confirm(confirmText))return;setBusy(id);setError("");setMessage("");try{await api(url,{method:"PATCH",body:JSON.stringify({id,status})});setMessage("操作成功，已写入审计日志。");await load()}catch(e){setError(e instanceof Error?e.message:"操作失败")}finally{setBusy("")}}
 const total=(o?.members||[]).reduce((n,x)=>n+Number(x.count),0);
 return <main className="wrap form-wrap admin-wrap">
 <nav className="admin-nav"><Link className="brand" href="/">LYM<span>全球平台</span></Link><span className="admin-label">管理控制台 · 已授权</span></nav>
 <div className="eyebrow" style={{marginTop:48}}>平台控制中心</div><h1>运营管理<br/><em>控制台。</em></h1>
 <p className="admin-intro">会员管理、广告审核、收入统计和安全审计。每次写操作均由服务端重新验证管理员权限。</p>
 <div className="admin-toolbar"><button className="admin-action" onClick={()=>void load()} disabled={!!busy}>刷新数据</button><span className="admin-label">实时读取 · 非托管余额</span></div>
 {error&&<div className="admin-alert error">{error}</div>}{message&&<div className="admin-alert">{message}</div>}
 <section className="admin-section"><h2>运营总览</h2><div className="admin-stats"><article><small>会员总数</small><strong>{total}</strong></article><article><small>待审核广告</small><strong>{o?.advertisingInquiries.find(x=>x.status==="pending")?.count||0}</strong></article><article><small>收入记录数</small><strong>{(o?.revenueReportingOnly||[]).reduce((n,x)=>n+Number(x.entries),0)}</strong></article></div></section>
 <section className="admin-section"><h2>会员管理 <small>最多 100 条</small></h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>会员</th><th>角色</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead><tbody>{members.map(m=><tr key={m.id}><td>{m.display_name||m.email}<small>{m.email}</small></td><td>{m.role}</td><td>{m.status}</td><td>{dt(m.created_at)}</td><td>{m.role==="admin"?"管理员受保护":<button className="admin-small-action" disabled={!!busy} onClick={()=>void mutate(m.id,"/api/admin/members",m.status==="suspended"?"active":"suspended",m.status==="suspended"?"确认恢复此会员？":"确认暂停此会员？")}>{busy===m.id?"处理中":m.status==="suspended"?"恢复":"暂停"}</button>}</td></tr>)}{!members.length&&<tr><td colSpan={5}>暂无会员</td></tr>}</tbody></table></div></section>
 <section className="admin-section"><h2>广告申请审核</h2><div className="admin-tabs">{["pending","approved","rejected","all"].map(s=><button key={s} className={tab===s?"selected":""} onClick={()=>setTab(s)}>{({pending:"待审核",approved:"已通过",rejected:"已拒绝",all:"全部"} as Record<string,string>)[s]}</button>)}</div><div className="admin-cards">{ads.filter(a=>tab==="all"||a.status===tab).map(a=><article className="admin-inquiry" key={a.id}><div className="admin-inquiry-head"><strong>{a.company_name}</strong><small>{a.status}</small></div><p>{a.contact_email} · {a.placement}</p><p>{a.message}</p><small>{dt(a.created_at)}</small>{a.status==="pending"&&<div className="admin-buttons"><button disabled={!!busy} onClick={()=>void mutate(a.id,"/api/admin/ads","approved","确认通过此广告申请？")}>通过</button><button disabled={!!busy} onClick={()=>void mutate(a.id,"/api/admin/ads","rejected","确认拒绝此广告申请？")}>拒绝</button></div>}</article>)}{!ads.some(a=>tab==="all"||a.status===tab)&&<p>当前分类暂无申请。</p>}</div></section>
 <section className="admin-section"><h2>收入统计</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>币种</th><th>状态</th><th>条数</th><th>金额（最小货币单位）</th></tr></thead><tbody>{(o?.revenueReportingOnly||[]).map((r,i)=><tr key={i}><td>{r.currency}</td><td>{r.status}</td><td>{r.entries}</td><td>{r.amount_minor}</td></tr>)}{!o?.revenueReportingOnly.length&&<tr><td colSpan={4}>暂无收入记录</td></tr>}</tbody></table></div><p className="admin-muted">此报表仅展示数据库记录，不代表已实际收款或可提现资金；不支持人工标记支付成功。</p></section>
 <section className="admin-section"><h2>安全审计日志 <small>最近 50 条</small></h2><div className="admin-cards">{events.map(e=><article className="admin-event" key={e.id}><strong>{e.event_type}</strong><small>{dt(e.created_at)} · 操作人：{e.actor_user_id||"系统"}</small><p>对象：{e.subject_id||"—"} · {JSON.stringify(e.metadata||{})}</p></article>)}{!events.length&&<p>暂无审计事件。</p>}</div></section>
 <div className="admin-footer"><span>LYM GLOBAL · 操作全程留痕</span><Link href="/">← 返回首页</Link></div>
 </main>
}
