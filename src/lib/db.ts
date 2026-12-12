import { Pool } from "pg";
const g = globalThis as unknown as { pgPool?: Pool };
export function getPool() {
 if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
 if (!g.pgPool) g.pgPool = new Pool({connectionString:process.env.DATABASE_URL,max:5,idleTimeoutMillis:10000,connectionTimeoutMillis:5000,ssl:process.env.NODE_ENV==="production"?{rejectUnauthorized:true}:undefined});
 return g.pgPool;
}
