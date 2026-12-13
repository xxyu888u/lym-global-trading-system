"use client";
import { useEffect } from "react";
export default function EnglishLayout({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = "en";
    return () => { document.documentElement.lang = "zh-CN"; };
  }, []);
  return <>{children}</>;
}
