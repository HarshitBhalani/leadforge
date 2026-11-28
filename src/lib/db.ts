import { Pool, types } from "pg";

// DATE columns stay plain "YYYY-MM-DD" strings: turning them into JS Dates shifts the day across time zones.
types.setTypeParser(1082, (v: string) => v);

// One shared connection pool per process (kept on globalThis so dev hot-reload doesn't leak pools).
const g = globalThis as unknown as { __leadforgePool?: Pool };

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set. Run `npm run setup:env`.");
  return new Pool({ connectionString, max: 10 });
}

export const pool: Pool = g.__leadforgePool ?? createPool();
g.__leadforgePool = pool;

export async function audit(userId: string | null, action: string, details: Record<string, unknown> = {}) {
  await pool.query("INSERT INTO audit_log (user_id, action, details) VALUES ($1, $2, $3)", [
    userId,
    action,
    JSON.stringify(details),
  ]);
}
