"use client";
import {useState} from "react";
import Link from "next/link";
export default function Advertise(){
  const[status,setStatus]=useState("");
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setStatus("正在提交…");
    const form=e.currentTarget;const f=new FormData(form);
    const payload={companyName:f.get("companyName"),email:f.get("email"),placement:f.get("placement"),message:f.get("message")};
    try{const r=await fetch("/api/ads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw new Error(d.error||"提交失败，请稍后重试");form.reset();setStatus("申请已收到，平台审核后将进一步联系。");}
    catch(x){setStatus(x instanceof Error?x.message:"提交失败，请稍后重试。");}
  }
  return <main className="wrap form-wrap">
    <Link className="brand" href="/">LYM<span>全球平台</span></Link>
    <div className="eyebrow" style={{marginTop:55}}>广告与商业合作</div>
    <h1>申请广告展示。</h1>
    <p>填写品牌与推广需求，提交后由平台审核。申请不代表广告自动获批或立即上线。</p>
    <form className="form" onSubmit={submit}>
      <label>公司／品牌名称<input name="companyName" required minLength={2} maxLength={160} placeholder="请输入公司或品牌名称"/></label>
      <label>联系邮箱<input name="email" type="email" required maxLength={254} placeholder="name@example.com"/></label>
      <label>希望申请的广告位置<select name="placement"><option value="homepage-banner">首页横幅广告位</option><option value="featured-card">精选展示卡</option><option value="sponsor">品牌赞助专区</option></select></label>
      <label>推广内容与合作需求<textarea name="message" required minLength={10} maxLength={2000} placeholder="请介绍品牌、推广内容、目标地区与合作需求"/></label>
      <button className="button primary" type="submit">提交广告申请</button>
      {status&&<div className="notice" role="status">{status}</div>}
    </form>
    <p className="notice">请勿提交密码、银行卡资料、支付凭证、身份证件或其他敏感信息。</p>
    <p><Link href="/">← 返回平台首页</Link></p>
  </main>;
}
