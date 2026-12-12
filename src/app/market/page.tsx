import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import MarketTerminal from "./market-terminal";
export default async function MarketPage(){
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user) redirect("/auth?next=/market");
 return <MarketTerminal/>;
}
