"use client";
import {useState} from "react";
import Link from "next/link";
export default function Advertise(){
  const[status,setStatus]=useState("");
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setStatus("正在提交…");
    const form=e.currentTarget;const f=new FormData(form);
    const payload={companyName:f.get("companyName"),email:f.get("email"),placement:f.get("placement"),message:f.get("message"),website:f.get("website")};
    try{const r=await fetch("/api/ads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw new Error(d.error||"提交失败，请稍后重试");form.reset();setStatus("申请已收到。无需注册账号，LYM 团队审核后会通过邮箱联系你。");}
    catch(x){setStatus(x instanceof Error?x.message:"提交失败，请稍后重试。");}
  }
  return <main className="wrap form-wrap">
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><Link className="brand" href="/">LYM<span>全球平台</span></Link><Link href="/en/advertise">English</Link></div>
    <div className="eyebrow" style={{marginTop:55}}>ADVERTISING & PARTNERSHIPS</div>
    <h1>让品牌获得全球曝光。</h1>
    <p>申请首页横幅、精选展示卡或品牌赞助位。提交报价需求无需注册账号；我们会先了解你的品牌、目标市场和推广周期，再确认可用位置与报价。</p>
    <div className="admin-section" style={{marginTop:22}}>
      <h2>合作位置</h2>
      <p><strong>首页横幅</strong> · 面向首页访客的品牌展示</p>
      <p><strong>精选展示卡</strong> · 产品、服务或活动推荐</p>
      <p><strong>品牌赞助专区</strong> · 定制品牌合作展示</p>
      <p className="admin-muted"><strong>标准挂牌价：US$200 / 广告位 / 月。</strong>具体档期、展示规格与素材要求以审核确认结果为准；提交申请不代表广告获批或已购买广告。</p>
    </div>
    <form className="form" onSubmit={submit}>
      <label>公司／品牌名称<input name="companyName" required minLength={2} maxLength={160} placeholder="请输入公司或品牌名称"/></label>
      <label>联系邮箱<input name="email" type="email" required maxLength={254} placeholder="name@example.com"/></label>
      <label>希望申请的广告位置<select name="placement"><option value="homepage-banner">首页横幅广告位</option><option value="featured-card">精选展示卡</option><option value="sponsor">品牌赞助专区</option></select></label>
      <label>推广内容与合作需求<textarea name="message" required minLength={10} maxLength={2000} placeholder="请介绍品牌、推广内容、目标地区、预算范围与合作周期"/></label>
      <div aria-hidden="true" style={{position:"absolute",width:1,height:1,overflow:"hidden",clip:"rect(0,0,0,0)"}}>
        <label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off"/></label>
      </div>
      <button className="button primary" type="submit">免费提交合作需求</button>
      {status&&<div className="notice" role="status">{status}</div>}
    </form>
    <p className="notice">请勿提交密码、银行卡资料、支付凭证、身份证件或其他敏感信息。提交信息仅用于回复本次合作咨询。</p>
    <p><Link href="/">← 返回平台首页</Link></p>
  </main>;
}
