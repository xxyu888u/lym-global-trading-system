"use client";

import { useCallback, useEffect, useState } from "react";

type AssetBalance = { assetCode: string; asset_scale?: number; assetScale?: number; balanceMinor: string; ledgerEntryCount: number };
type AssetMember = {
  id: string;
  email: string;
  display_name: string;
  asset_frozen: boolean;
  freeze_reason: string | null;
  frozen_at: string | null;
  assets: AssetBalance[];
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data as T;
}

export default function AssetFreezePanel() {
  const [members, setMembers] = useState<AssetMember[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const result = await request<{ members: AssetMember[]; note: string }>("/api/admin/asset-controls");
      setMembers(result.members);
      setNote(result.note);
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "资产数据加载失败");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function changeState(member: AssetMember, action: "freeze" | "unfreeze") {
    const verb = action === "freeze" ? "冻结" : "解冻";
    if (!window.confirm(`确认${verb}此用户在 LYM 平台内部的全部资产操作？余额不会被没收、扣除或转移。`)) return;
    const reason = window.prompt(`请填写${verb}原因（至少10个字符）：`);
    if (reason === null) return;
    if (reason.trim().length < 10) {
      setError("操作原因至少需要10个字符。");
      return;
    }
    setBusy(member.id);
    setError("");
    setMessage("");
    try {
      const result = await request<{ message: string }>("/api/admin/asset-controls", {
        method: "POST",
        body: JSON.stringify({
          userId: member.id,
          action,
          confirm: action === "freeze" ? "FREEZE_ASSETS" : "UNFREEZE_ASSETS",
          reason: reason.trim()
        })
      });
      setMessage(result.message);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "资产控制操作失败");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="admin-section" id="asset-controls" aria-label="平台内部资产冻结控制">
      <div className="eyebrow">FOUNDER ASSET CONTROL</div>
      <h2>平台资产冻结 / 解冻</h2>
      <p className="admin-muted">
        与账号冻结完全独立。冻结后，数据库账本拒绝向该用户资产账户写入任何新流水；余额和历史流水保留。
        只有唯一创始人可以操作，AI 管理员只能上报风险，不能审批或执行。
      </p>
      <div className="admin-toolbar">
        <button type="button" className="admin-action" onClick={() => void load()} disabled={!!busy}>刷新资产数据</button>
        <span className="admin-label">双重记账 · 不可变流水 · 不显示虚构余额</span>
      </div>
      {error && <div className="admin-alert error" role="alert">{error}</div>}
      {message && <div className="admin-alert" role="status">{message}</div>}
      {note && <p className="admin-muted">{note}</p>}
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>用户</th><th>资产余额（最小单位）</th><th>资产状态</th><th>冻结原因 / 时间</th><th>创始人操作</th></tr></thead>
          <tbody>
            {members.map(member => (
              <tr key={member.id}>
                <td>{member.display_name || member.email}<small>{member.email}</small></td>
                <td>
                  {member.assets.length
                    ? member.assets.map(asset => (
                      <div key={asset.assetCode}>
                        <strong>{asset.assetCode} {asset.balanceMinor}</strong>
                        <small>{asset.ledgerEntryCount} 条账本流水 · 精度 {asset.assetScale ?? asset.asset_scale ?? 2}</small>
                      </div>
                    ))
                    : "暂无已建立资产账户"}
                </td>
                <td>{member.asset_frozen ? "平台资产操作已冻结" : "未冻结"}</td>
                <td>{member.asset_frozen
                  ? <>{member.freeze_reason}<small>{member.frozen_at ? new Date(member.frozen_at).toLocaleString("zh-CN", { hour12: false }) : ""}</small></>
                  : "—"}</td>
                <td>
                  <button
                    type="button"
                    className="admin-small-action"
                    disabled={!!busy}
                    style={member.asset_frozen ? undefined : { borderColor: "#a65b5b", color: "#ffb4b4" }}
                    onClick={() => void changeState(member, member.asset_frozen ? "unfreeze" : "freeze")}
                  >
                    {busy === member.id ? "处理中…" : member.asset_frozen ? "创始人解冻资产" : "创始人冻结资产"}
                  </button>
                </td>
              </tr>
            ))}
            {loaded && members.length === 0 && <tr><td colSpan={5}>暂无普通用户。</td></tr>}
            {!loaded && !error && <tr><td colSpan={5}>正在加载资产控制数据…</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
