"use client";
import { authClient } from "@/lib/auth-client";

export default function LogoutButton() {
  async function logout() {
    await authClient.signOut();
    window.location.assign("/auth");
  }
  return <button className="dashboard-logout" type="button" onClick={logout}>退出登录</button>;
}
