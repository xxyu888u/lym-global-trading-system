import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import MarketTerminal from "./market-terminal";
export const metadata: Metadata = { title: "实时行情终端", robots: { index: false, follow: false } };

export default async function MarketPage(){
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user) redirect("/auth?next=/market");
 return <MarketTerminal/>;
}
