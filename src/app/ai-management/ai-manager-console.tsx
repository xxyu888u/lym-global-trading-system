"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";

type RiskCase = {
  id: string;
  subject_user_id: string;
  subject_username?: string | null;
  subject_email?: string | null;
  reporter_username?: string | null;
  reporter_email?: string | null;
  category: string;
  evidence_summary: string;
  status: string;
  decision_note?: string | null;
  created_at: string;
  decided_at?: string | null;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data as T;
}
const dateText = (value: string) => new Date(value).toLocaleString("zh-CN", { hour12: false });
const categoryText: Record<string, string> = {
  suspected_fraud: "疑似欺诈／黑灰产",
  sanctions_risk: "制裁或合规风险",
  abuse: "滥用或违规行为",
  other: "其他风险"
};

export default function AIManagerConsole() {
  const [subjectUserId, setSubjectUserId] = useState("");
  const [category, setCategory] = useState("suspected_fraud");
  const [evidence, setEvidence] = useState("");
  const [cases, setCases] = useState<RiskCase[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const result = await api<{ cases: RiskCase[] }>("/api/admin/risk-cases");
      setCases(result.cases);
    } catch (e) {
      setError(e instanceof Error ? e.message : "风险案件加载失败");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (evidence.trim().length < 20) {
      setError("证据摘要至少需要20个字符。");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/admin/risk-cases", {
        method: "POST",
        body: JSON.stringify({
          subjectUserId: subjectUserId.trim(),
          category,
          evidenceSummary: evidence.trim()
        })
      });
      setSubjectUserId("");
      setEvidence("");
      setMessage("风险报告已提交至创始人独立审核队列；未自动冻结账号或资产。");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "风险上报失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="wrap form-wrap admin-wrap">
      <nav className="admin-nav">
        <Link className="brand" href="/">LYM<span>全球平台</span></Link>
        <span className="admin-label">AI 管理工作区 · 唯一授权身份</span>
      </nav>
      <div className="eyebrow" style={{ marginTop: 48 }}>LYM AI OPERATIONS</div>
      <h1>AI 管理<br/><em>风险运营中心。</em></h1>
      <p className="admin-intro">
        此工作区仅向唯一配置的 AI 管理身份开放。负责风险线索整理、证据摘要、案件上报和运营监控。
        AI 不得审批自己提交的报告，不得授予自己权限，也不会因提交报告而自动冻结账号或资产。
      </p>
      <section className="admin-section" aria-label="风险上报">
        <div className="eyebrow">RISK INTAKE</div>
        <h2>提交风险报告</h2>
        <p className="admin-muted">只提交可核验事实与来源；不提交密码、验证码或完整证件号码。报告进入创始人独立审核队列。</p>
        <form className="form" onSubmit={submit}>
          <label>目标用户 ID
            <input required value={subjectUserId} onChange={e => setSubjectUserId(e.target.value)} maxLength={128} placeholder="填写需要核查的用户 ID"/>
          </label>
          <label>风险类别
            <select value={category} onChange={e => setCategory(e.target.value)}>
              <option value="suspected_fraud">疑似欺诈／黑灰产</option>
              <option value="sanctions_risk">制裁或合规风险</option>
              <option value="abuse">滥用或违规行为</option>
              <option value="other">其他风险</option>
            </select>
          </label>
          <label>证据摘要（至少20字）
            <textarea required minLength={20} maxLength={4000} value={evidence} onChange={e => setEvidence(e.target.value)} placeholder="描述可核验事实、证据来源、时间范围和风险依据。"/>
          </label>
          <button className="button primary" type="submit" disabled={busy || !subjectUserId.trim() || evidence.trim().length < 20}>
            {busy ? "提交中…" : "提交风险报告"}
          </button>
        </form>
        {error && <div className="admin-alert error" role="alert">{error}</div>}
        {message && <div className="admin-alert" role="status">{message}</div>}
      </section>
      <section className="admin-section">
        <div className="admin-toolbar">
          <h2>风险报告记录</h2>
          <button className="admin-action" type="button" onClick={() => void load()} disabled={busy}>刷新</button>
        </div>
        <div className="admin-cards">
          {cases.map(item => (
            <article className="admin-inquiry" key={item.id}>
              <div className="admin-inquiry-head">
                <strong>{categoryText[item.category] || item.category}</strong>
                <small>{item.status === "pending" ? "等待创始人审核" : item.status === "approved" ? "已批准" : item.status === "rejected" ? "已驳回" : item.status}</small>
              </div>
              <p>目标用户：{item.subject_username || item.subject_email || item.subject_user_id}</p>
              <p>{item.evidence_summary}</p>
              <small>上报时间：{dateText(item.created_at)}</small>
              {item.decision_note && <p className="admin-muted">审核意见：{item.decision_note}</p>}
            </article>
          ))}
          {!cases.length && <p>暂无风险报告记录。</p>}
        </div>
      </section>
      <div className="admin-footer"><span>LYM AI OPERATIONS · 仅报告，不自批</span><Link href="/">返回首页</Link></div>
    </main>
  );
}
