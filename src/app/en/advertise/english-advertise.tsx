"use client";
import { useState } from "react";
import Link from "next/link";
export default function EnglishAdvertise(){
 const [status,setStatus]=useState("");
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setStatus("Submitting…");
  const form=e.currentTarget;const f=new FormData(form);
  const payload={companyName:f.get("companyName"),email:f.get("email"),placement:f.get("placement"),message:f.get("message"),website:f.get("website")};
  try{const r=await fetch("/api/ads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Submission failed. Please try again.");form.reset();setStatus("Your inquiry has been received. The LYM team will review it and contact you by email.");}
  catch(x){setStatus(x instanceof Error?x.message:"Submission failed. Please try again.");}
 }
 return <main className="wrap form-wrap"><Link className="brand" href="/en">LYM<span>GLOBAL</span></Link><div className="eyebrow" style={{marginTop:55}}>ADVERTISING & PARTNERSHIPS</div><h1>Put your brand in front of a global audience.</h1><p>Apply for a homepage banner, featured card or sponsored placement. Standard listed price: <strong>US$200 per placement per month</strong>. Submission is free and does not constitute approval or purchase.</p>
 <div className="admin-section" style={{marginTop:22}}><h2>Available placements</h2><p><strong>Homepage banner</strong> · Brand visibility on the homepage</p><p><strong>Featured card</strong> · Product, service or campaign feature</p><p><strong>Sponsored placement</strong> · Dedicated partner presentation</p><p className="admin-muted">Final schedule, display specifications and creative requirements are confirmed after review.</p></div>
 <form className="form" onSubmit={submit}><label>Company / brand name<input name="companyName" required minLength={2} maxLength={160} placeholder="Company or brand name"/></label><label>Contact email<input name="email" type="email" required maxLength={254} placeholder="name@example.com"/></label><label>Requested placement<select name="placement"><option value="homepage-banner">Homepage banner</option><option value="featured-card">Featured card</option><option value="sponsor">Sponsored placement</option></select></label><label>Campaign and partnership details<textarea name="message" required minLength={10} maxLength={2000} placeholder="Describe your brand, campaign, target regions, budget and preferred duration"/></label><div aria-hidden="true" style={{position:"absolute",width:1,height:1,overflow:"hidden",clip:"rect(0,0,0,0)"}}><label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off"/></label></div><button className="button primary" type="submit">Submit free inquiry</button>{status&&<div className="notice" role="status">{status}</div>}</form>
 <p className="notice">Do not submit passwords, bank details, payment credentials, identity documents or other sensitive information. Submitted details are used only to respond to this inquiry.</p><p><Link href="/en">← Back to LYM Global</Link> · <Link href="/advertise">中文申请页面</Link></p></main>;
}
