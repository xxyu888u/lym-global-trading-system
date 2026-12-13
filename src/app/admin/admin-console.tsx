"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import Link from "next/link";
import AssetFreezePanel from "./asset-freeze-panel";
type M={id:string;email:string;display_name:string;role:string;status:string;membership_tier?:string;created_at:string};
type A={id:string;company_name:string;contact_email:string;placement:string;message:string;status:string;created_at:string;pipeline_stage?:string;quote_amount_minor?:string|null;quote_currency?:string;internal_notes?:string|null;next_follow_up_at?:string|null};
type E={id:string;actor_user_id:string|null;event_type:string;subject_id:string|null;metadata:unknown;created_at:string};
type AdminUser={id:string;email:string;display_name:string;role:string;status:string;created_at:string};
type RiskCase={id:string;subject_user_id:string;subject_username?:string|null;subject_email?:string|null;reporter_user_id:string;reporter_username?:string|null;reporter_email?:string|null;category:string;evidence_summary:string;status:string;decision_note?:string|null;decided_at?:string|null;created_at:string};
type O={members:{status:string;count:number}[];advertisingInquiries:{status:string;count:number}[];revenueReportingOnly:{currency:string;status:string;entries:number;amount_minor:string}[];note:string};
async function api<T>(url:string,init?:RequestInit):Promise<T>{const r=await fetch(url,{...init,headers:{"Content-Type":"application/json",...(init?.headers||{})},cache:"no-store"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"请求失败");return d as T}
const dt=(s:string)=>new Date(s).toLocaleString("zh-CN",{hour12:false});
const stageName=(s?:string)=>({new:"新线索",contacted:"已联系",quoted:"已报价",won:"商务成交（未核验付款）",lost:"已流失"}[s||"new"]||"新线索");
function jumpTo(id:string){const target=document.getElementById(id);if(!target){window.alert("该模块当前不可用，请刷新后重试。");return;}target.scrollIntoView({behavior:"smooth",block:"start"});history.replaceState(null,"",`#${id}`)}
export default function AdminConsole(){
 const [o,setO]=useState<O|null>(null),[members,setMembers]=useState<M[]>([]),[ads,setAds]=useState<A[]>([]),[events,setEvents]=useState<E[]>([]),[admins,setAdmins]=useState<AdminUser[]|null>(null),[riskCases,setRiskCases]=useState<RiskCase[]>([]);
 const [riskSubjectId,setRiskSubjectId]=useState(""),[riskCategory,setRiskCategory]=useState("suspected_fraud"),[riskEvidence,setRiskEvidence]=useState("");
 const [tab,setTab]=useState("pending"),[busy,setBusy]=useState(""),[error,setError]=useState(""),[message,setMessage]=useState(""),[userQuery,setUserQuery]=useState("");
 const load=useCallback(async()=>{setError("");const tasks=await Promise.allSettled([api<O>("/api/admin/overview"),api<{members:M[]}>("/api/admin/members?limit=100&q="+encodeURIComponent(userQuery)),api<{inquiries:A[]}>("/api/admin/ads"),api<{events:E[]}>("/api/admin/audit?limit=50"),api<{administrators:AdminUser[]}>("/api/admin/administrators"),api<{cases:RiskCase[]}>("/api/admin/risk-cases")]);const labels=["运营总览","账号列表","广告申请","审计日志","创始人任免","风险案件"];const failures:string[]=[];tasks.forEach((result,index)=>{if(result.status==="rejected"){failures.push(labels[index]);return;}const value=result.value as any;if(index===0)setO(value as O);if(index===1)setMembers(value.members as M[]);if(index===2)setAds(value.inquiries as A[]);if(index===3)setEvents(value.events as E[]);if(index===4)setAdmins(value.administrators as AdminUser[]);if(index===5)setRiskCases(value.cases as RiskCase[])});if(tasks[4].status==="rejected")setAdmins(null);setError(failures.length?`部分模块加载失败：${failures.join("、")}。可点击刷新重试；其他已加载模块仍可使用。`:"")},[userQuery]);
 useEffect(()=>{void load()},[load]);
 async function mutate(id:string,url:string,status:string,confirmText:string){if(!window.confirm(confirmText))return;setBusy(id);setError("");setMessage("");try{await api(url,{method:"PATCH",body:JSON.stringify({id,status})});setMessage("操作成功，已写入审计日志。");await load()}catch(e){setError(e instanceof Error?e.message:"操作失败")}finally{setBusy("")}}
 async function grantMembership(id:string,membershipTier:string){setBusy(id);setError("");setMessage("");try{await api("/api/admin/members",{method:"PATCH",body:JSON.stringify({id,membershipTier})});setMessage("会员权限已更新，操作已写入审计日志。");await load()}catch(e){setError(e instanceof Error?e.message:"会员授权失败")}finally{setBusy("")}}
 async function deleteFrozenAccount(id:string,email:string){
  const typed=window.prompt("此操作仅适用于已冻结账号。将停用该账号并撤销全部登录会话，审计及业务记录保留。\n请输入 DELETE 确认删除："+email);
  if(typed!=="DELETE")return;
  setBusy(id);setError("");setMessage("");
  try{await api("/api/admin/members/delete",{method:"POST",body:JSON.stringify({id,confirm:"DELETE"})});setMessage("账号已停用，登录会话已撤销，审计记录已保留。");await load()}
  catch(e){setError(e instanceof Error?e.message:"删除失败")}
  finally{setBusy("")}
 }
 async function directFreezeAccount(id:string,email:string){
  if(!window.confirm("创始人直接冻结将立即停用该账号并撤销全部登录会话。此操作不会冻结外部钱包或第三方平台资产。是否继续？"))return;
  const reason=window.prompt("请填写冻结原因（至少10个字符）：");
  if(reason===null)return;
  if(reason.trim().length<10){setError("冻结原因至少需要10个字符");return;}
  setBusy(id);setError("");setMessage("");
  try{
   const result=await api<{assetsFrozen:boolean;assetFreezeNote?:string}>("/api/admin/freeze-account",{method:"POST",body:JSON.stringify({id,confirm:"FREEZE",reason:reason.trim()})});
   setMessage("账号已冻结，全部登录会话已撤销。"+(result.assetsFrozen?"资产冻结已由托管服务确认。":(result.assetFreezeNote||"未冻结外部资产。")));
   await load();
  }catch(e){setError(e instanceof Error?e.message:"冻结账号失败")}
  finally{setBusy("")}
 }
 async function submitRiskCase(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(riskEvidence.trim().length<20){setError("证据摘要至少需要20个字符");return;}
  setBusy("risk");setError("");setMessage("");
  try{
   await api("/api/admin/risk-cases",{method:"POST",body:JSON.stringify({subjectUserId:riskSubjectId.trim(),category:riskCategory,evidenceSummary:riskEvidence.trim()})});
   setRiskSubjectId("");setRiskEvidence("");
   setMessage("风险上报已提交。账号尚未冻结，只有创始人独立审核批准后才会冻结。");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"风险上报失败")}
  finally{setBusy("")}
 }
 async function decideRiskCase(id:string,decision:"approved"|"rejected"){
  if(!window.confirm(decision==="approved"?"批准后将立即冻结该账号并撤销登录会话。确认批准？":"确认驳回此风险上报？"))return;
  const note=window.prompt("请填写审核依据（至少10个字符）：");
  if(note===null)return;
  if(note.trim().length<10){setError("审核依据至少需要10个字符");return;}
  setBusy(id);setError("");setMessage("");
  try{
   await api("/api/admin/risk-cases",{method:"PATCH",body:JSON.stringify({caseId:id,decision,note:note.trim()})});
   setMessage(decision==="approved"?"风险案件已批准，账号已冻结并撤销登录会话。":"风险案件已驳回，账号状态未改变。");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"风险案件处理失败")}
  finally{setBusy("")}
 }
 async function updatePipeline(id:string,stage:string){
  let quoteAmountMinor:number|undefined;
  if(stage==="quoted"){
   const raw=window.prompt("请输入报价金额（美元，例如 250 或 250.00）：");
   if(raw===null)return;
   if(!/^\\d{1,10}(?:\\.\\d{1,2})?$/.test(raw.trim())){setError("报价金额格式不正确");return;}
   quoteAmountMinor=Math.round(Number(raw)*100);
   if(!Number.isSafeInteger(quoteAmountMinor)){setError("报价金额超出允许范围");return;}
  }
  if(stage==="won"&&!window.confirm("确认记录为商务成交？注意：成交不代表已经收款，也不会计入已收收入。"))return;
  setBusy(id);setError("");setMessage("");
  try{
   await api("/api/admin/ads",{method:"PATCH",body:JSON.stringify({id,stage,...(quoteAmountMinor===undefined?{}:{quoteAmountMinor}),quoteCurrency:"USD"})});
   setMessage(stage==="won"?"已记录商务成交；尚未确认到账，不计入收入。":"广告客户跟进阶段已更新并写入审计日志。");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"更新销售阶段失败")}
  finally{setBusy("")}
 }
 const total=(o?.members||[]).reduce((n,x)=>n+Number(x.count),0);
 return <main className="wrap form-wrap admin-wrap">
 <nav className="admin-nav"><Link className="brand" href="/">LYM<span>全球平台</span></Link><span className="admin-label">管理控制台 · 已授权</span></nav>
 <div className="eyebrow" style={{marginTop:48}}>平台控制中心</div><h1>运营管理<br/><em>控制台。</em></h1>
 <p className="admin-intro">创始人工作区将永久会员权益与平台最高管理、用户管理及授权能力整合在同一控制台。所有管理操作由服务端权限校验并写入审计记录。</p>
 {admins!==null&&<section className="admin-section" aria-label="创始人永久会员与最高管理权限">
  <div className="eyebrow">FOUNDER EXCLUSIVE WORKSPACE</div><h2>创始人专属工作区</h2>
  <div className="admin-stats">
   <article><small>会员身份</small><strong>永久会员</strong><p className="admin-muted">Lifetime · 永不过期 · 无需续费或购买</p></article>
   <article><small>会员权益</small><strong>完整会员等级</strong><p className="admin-muted">永久享有平台已开放的会员级别功能；尚在规划的权益会在正式上线后开放，不提前视为已交付。</p></article>
   <article><small>管理身份</small><strong>创始人 / 最高权限</strong><p className="admin-muted">由服务端唯一创始人白名单确认，普通管理员不能更改或撤销。</p></article>
  </div>
  <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>权限模块</th><th>创始人权限</th><th>执行规则</th></tr></thead><tbody>
   <tr><td>会员功能</td><td>永久享有</td><td>不扣费、不续费、不受会员到期时间限制</td></tr>
   <tr><td>用户与会员授权</td><td>最高管理</td><td>授予或调整会员等级、冻结与恢复账号</td></tr>
   <tr><td>管理员授权</td><td>最高管理</td><td>任命或撤销普通管理员；创始人身份不可由后台修改</td></tr>
   <tr><td>平台运营</td><td>最高管理</td><td>广告审核、运营报表、审计日志与冻结账号删除</td></tr>
  </tbody></table></div>
  <p className="admin-muted">说明：创始人永久会员权益与创始人管理权限是两组独立权限，同时在此工作区展示。涉及资金限制或风险处置仍须依照证据、明确审批和完整审计执行；本控制台不会把规划中的功能标记为已上线。</p>
 </section>}
 <section className="admin-section" aria-label="创始人功能快捷入口">
  <div className="eyebrow">FOUNDER CONTROL PANEL</div><h2>创始人功能总入口</h2>
  <p className="admin-muted">点击下方入口定位到对应模块。各模块独立加载，单一接口异常不会导致整个总入口失效。</p>
  <div className="admin-quick-actions" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10}}>
   <button type="button" className="admin-action" onClick={()=>jumpTo("overview")}>平台总览</button>
   <Link className="admin-action" href="/market">实时行情分析终端</Link>
   <button type="button" className="admin-action" onClick={()=>jumpTo("administrators")}>管理员任免</button>
   <button type="button" className="admin-action" onClick={()=>jumpTo("members")}>用户 / 会员管理</button><button type="button" className="admin-action" onClick={()=>jumpTo("asset-controls")}>平台资产冻结</button><button type="button" className="admin-action" onClick={()=>jumpTo("risk-cases")}>风险上报审批</button>
   <button type="button" className="admin-action" onClick={()=>jumpTo("advertising")}>广告审核</button>
   <button type="button" className="admin-action" onClick={()=>jumpTo("revenue")}>收入统计</button>
   <button type="button" className="admin-action" onClick={()=>jumpTo("audit")}>安全审计</button>
   <Link className="admin-action" href="/dashboard">会员功能工作台</Link>
   <Link className="admin-action" href="/">平台首页</Link>
  </div>
 </section>
 <div className="admin-toolbar"><button className="admin-action" onClick={()=>void load()} disabled={!!busy}>刷新数据</button><span className="admin-label">实时读取 · 非托管余额</span></div>
 {error&&<div className="admin-alert error">{error}</div>}{message&&<div className="admin-alert">{message}</div>}
 <section className="admin-section" id="overview"><h2>运营总览</h2><div className="admin-stats"><article><small>会员总数</small><strong>{total}</strong></article><article><small>待审核广告</small><strong>{o?.advertisingInquiries.find(x=>x.status==="pending")?.count||0}</strong></article><article><small>收入记录数</small><strong>{(o?.revenueReportingOnly||[]).reduce((n,x)=>n+Number(x.entries),0)}</strong></article></div></section>
 {admins!==null&&<section className="admin-section" id="administrators"><h2>最高管理员权限 · 管理员任命</h2><p className="admin-muted">只有平台所有者可见此区域。最高管理员由 Vercel 服务端 SUPER_ADMIN_USER_IDS 白名单指定，不能通过本页面降级或移除；此处可任命或撤销普通管理员。</p><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>账户</th><th>当前权限</th><th>状态</th><th>操作</th></tr></thead><tbody>{members.filter(m=>m.status==="active"&&!admins.some(a=>a.id===m.id)).map(m=><tr key={m.id}><td>{m.display_name||m.email}<small>{m.email}</small></td><td>普通会员</td><td>{m.status}</td><td><button className="admin-small-action" disabled={!!busy} onClick={()=>void mutate(m.id,"/api/admin/administrators","admin","确认任命此账户为普通管理员？")}>任命管理员</button></td></tr>)}{admins.map(a=><tr key={a.id}><td>{a.display_name||a.email}<small>{a.email}</small></td><td>{a.role==="admin"?"普通管理员":"最高管理员"}</td><td>{a.status}</td><td>{a.role==="admin"?<button className="admin-small-action" disabled={!!busy} onClick={()=>void mutate(a.id,"/api/admin/administrators","member","确认撤销此管理员权限？")}>撤销权限</button>:"最高权限保护"}</td></tr>)}</tbody></table></div></section>}{admins===null&&<section className="admin-section" id="administrators"><h2>管理员任免</h2><p className="admin-muted">创始人任免数据当前未能加载。请点击“刷新数据”重试；其他管理模块不受此影响。</p></section>}{admins!==null&&<AssetFreezePanel />}
 <section className="admin-section" id="members"><h2>账号管理 <small>创始人可直接冻结；AI 管理员仅可上报风险</small></h2><input aria-label="搜索用户" placeholder="搜索用户名、邮箱或用户 ID" value={userQuery} onChange={e=>setUserQuery(e.target.value)} style={{width:"100%",maxWidth:480,marginBottom:14,background:"#101a2b",border:"1px solid var(--line)",padding:12,color:"white"}}/><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>会员</th><th>角色</th><th>会员等级</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead><tbody>{members.map(m=><tr key={m.id}><td>{m.display_name||m.email}<small>{m.email}</small></td><td>{m.role}</td><td>{m.membership_tier||"free"}</td><td>{m.status==="suspended"?"已冻结":m.status==="deleted"?"已删除":m.status==="active"?"正常":m.status}</td><td>{dt(m.created_at)}</td><td>{m.role!=="member"?"系统账号受保护":m.status==="deleted"?"已删除":<>{admins!==null&&m.status==="active"&&<div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:8}}>{[["daily","每日会员"],["monthly","月度会员"],["yearly","年度会员"],["lifetime","永久会员"]].map(([tier,label])=><button key={tier} className="admin-small-action" disabled={!!busy} onClick={()=>void grantMembership(m.id,tier)}>{m.membership_tier===tier?"已授予":label}</button>)}</div> }{m.status==="suspended"?<button className="admin-small-action" disabled={!!busy} onClick={()=>void mutate(m.id,"/api/admin/members","active","确认恢复此会员？")}>恢复账号</button>:m.status==="active"?<>{admins!==null&&<button className="admin-small-action" disabled={!!busy} style={{borderColor:"#a65b5b",color:"#ffb4b4",marginRight:6}} onClick={()=>void directFreezeAccount(m.id,m.email)}>创始人直接冻结</button>}<button className="admin-small-action" disabled={!!busy} onClick={()=>{setRiskSubjectId(m.id);jumpTo("risk-cases")}}>上报风险</button></>:"待激活"}{admins!==null&&m.status==="suspended"&&<button className="admin-small-action" disabled={!!busy} style={{marginLeft:8,borderColor:"#a65b5b",color:"#ffb4b4"}} onClick={()=>void deleteFrozenAccount(m.id,m.email)}>删除冻结账号</button>}</>}</td></tr>)}{!members.length&&<tr><td colSpan={6}>暂无会员</td></tr>}</tbody></table></div></section>
 <section className="admin-section" id="risk-cases">
  <h2>风险上报与创始人审批</h2>
  <p className="admin-muted">上报只建立证据记录，不会自动冻结账号。只有唯一创始人可独立审批；上报人不能审批自己提交的案件。创始人也可在账号列表使用“创始人直接冻结”按钮；AI 管理员只能上报、不能审批或执行冻结。LYM 当前未接入资金托管或资产控制服务，因此不能冻结外部钱包或第三方平台资产。</p>
  <form className="form" onSubmit={submitRiskCase}>
   <label>目标用户 ID<input required value={riskSubjectId} onChange={e=>setRiskSubjectId(e.target.value)} maxLength={128} placeholder="输入需要审核的用户 ID"/></label>
   <label>风险类别<select value={riskCategory} onChange={e=>setRiskCategory(e.target.value)}><option value="suspected_fraud">疑似欺诈／黑灰产</option><option value="sanctions_risk">制裁或合规风险</option><option value="abuse">滥用或违规行为</option><option value="other">其他风险</option></select></label>
   <label>证据摘要（至少20字）<textarea required minLength={20} maxLength={4000} value={riskEvidence} onChange={e=>setRiskEvidence(e.target.value)} placeholder="描述可核验的事实、证据来源和风险依据。不要填写密码、验证码或完整证件号码。"/></label>
   <button className="button primary" type="submit" disabled={!!busy||!riskSubjectId.trim()||riskEvidence.trim().length<20}>{busy==="risk"?"提交中…":"提交风险上报（不冻结账号）"}</button>
  </form>
  <div className="admin-cards">{riskCases.map(c=><article className="admin-inquiry" key={c.id}>
   <div className="admin-inquiry-head"><strong>{({suspected_fraud:"疑似欺诈／黑灰产",sanctions_risk:"制裁或合规风险",abuse:"滥用或违规行为",other:"其他风险"} as Record<string,string>)[c.category]||c.category}</strong><small>{({pending:"待创始人审批",approved:"已批准并冻结账号",rejected:"已驳回"} as Record<string,string>)[c.status]||c.status}</small></div>
   <p>目标账户：{c.subject_username||c.subject_email||c.subject_user_id} · 上报人：{c.reporter_username||c.reporter_email||c.reporter_user_id}</p>
   <p>{c.evidence_summary}</p><small>上报时间：{dt(c.created_at)}{c.decided_at&&" · 审核时间："+dt(c.decided_at)}</small>
   {c.decision_note&&<p className="admin-muted">审核依据：{c.decision_note}</p>}
   {c.status==="pending"&&admins!==null&&<div className="admin-buttons"><button disabled={!!busy} onClick={()=>void decideRiskCase(c.id,"approved")}>批准并冻结账号</button><button disabled={!!busy} onClick={()=>void decideRiskCase(c.id,"rejected")}>驳回上报</button></div>}
  </article>)}{!riskCases.length&&<p>暂无风险上报记录。</p>}</div>
 </section>
 <section className="admin-section" id="advertising"><h2>广告申请审核</h2><div className="admin-tabs">{["pending","approved","rejected","all"].map(s=><button key={s} className={tab===s?"selected":""} onClick={()=>setTab(s)}>{({pending:"待审核",approved:"已通过",rejected:"已拒绝",all:"全部"} as Record<string,string>)[s]}</button>)}</div><div className="admin-cards">{ads.filter(a=>tab==="all"||a.status===tab).map(a=><article className="admin-inquiry" key={a.id}><div className="admin-inquiry-head"><strong>{a.company_name}</strong><small>{a.status}</small></div><p>{a.contact_email} · {a.placement}</p><p>{a.message}</p><small>{dt(a.created_at)}</small><p className="admin-muted">销售阶段：{stageName(a.pipeline_stage)}{a.quote_amount_minor!==null&&a.quote_amount_minor!==undefined&&<span> · 报价：{a.quote_currency||"USD"} {(Number(a.quote_amount_minor)/100).toFixed(2)}</span>}{a.next_follow_up_at&&<span> · 下次跟进：{dt(a.next_follow_up_at)}</span>}</p><div className="admin-buttons"><button disabled={!!busy} onClick={()=>void updatePipeline(a.id,"contacted")}>已联系</button><button disabled={!!busy} onClick={()=>void updatePipeline(a.id,"quoted")}>录入报价</button><button disabled={!!busy} onClick={()=>void updatePipeline(a.id,"won")}>记录成交</button><button disabled={!!busy} onClick={()=>void updatePipeline(a.id,"lost")}>标记流失</button></div>{a.status==="pending"&&<div className="admin-buttons"><button disabled={!!busy} onClick={()=>void mutate(a.id,"/api/admin/ads","approved","确认通过此广告申请？")}>通过</button><button disabled={!!busy} onClick={()=>void mutate(a.id,"/api/admin/ads","rejected","确认拒绝此广告申请？")}>拒绝</button></div>}</article>)}{!ads.some(a=>tab==="all"||a.status===tab)&&<p>当前分类暂无申请。</p>}</div></section>
 <section className="admin-section" id="revenue"><h2>收入统计</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>币种</th><th>状态</th><th>条数</th><th>金额（最小货币单位）</th></tr></thead><tbody>{(o?.revenueReportingOnly||[]).map((r,i)=><tr key={i}><td>{r.currency}</td><td>{r.status}</td><td>{r.entries}</td><td>{r.amount_minor}</td></tr>)}{!o?.revenueReportingOnly.length&&<tr><td colSpan={4}>暂无收入记录</td></tr>}</tbody></table></div><p className="admin-muted">此报表仅展示数据库记录，不代表已实际收款或可提现资金；不支持人工标记支付成功。</p></section>
 <section className="admin-section" id="audit"><h2>安全审计日志 <small>最近 50 条</small></h2><div className="admin-cards">{events.map(e=><article className="admin-event" key={e.id}><strong>{e.event_type}</strong><small>{dt(e.created_at)} · 操作人：{e.actor_user_id||"系统"}</small><p>对象：{e.subject_id||"—"} · {JSON.stringify(e.metadata||{})}</p></article>)}{!events.length&&<p>暂无审计事件。</p>}</div></section>
 <div className="admin-footer"><span>LYM GLOBAL · 操作全程留痕</span><Link href="/">← 返回首页</Link></div>
 </main>
}
