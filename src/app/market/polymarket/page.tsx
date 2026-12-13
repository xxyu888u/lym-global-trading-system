import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import PolymarketTerminal from "../polymarket-terminal";
export default async function PolymarketPage() {
 const session = await auth.api.getSession({ headers: await headers() });
 if (!session?.user) redirect("/auth?next=/market/polymarket");
 return <PolymarketTerminal />;
}
