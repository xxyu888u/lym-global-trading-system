import {NextResponse} from "next/server";
import {getPool} from "@/lib/db";
export const runtime="nodejs";
export async function GET(){try{await getPool().query("SELECT 1");return NextResponse.json({status:"ok",database:"connected"});}catch{return NextResponse.json({status:"degraded"},{status:503});}}
