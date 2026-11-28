// Re-run the website audits of a search (e.g. after improving the audit rules).
// Usage: npm run audit:rerun -- <search-id>
import { PgBoss } from "pg-boss";
import { pool } from "../src/lib/db";
import { enqueueAudits } from "../worker/audit/schedule";

async function main() {
  const id = process.argv[2];
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Usage: npm run audit:rerun -- <search-id>");
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, supervise: false, schedule: false, migrate: false });
  await boss.start();
  console.log(`Queued ${await enqueueAudits(boss, id)} website audits. The worker must be running.`);
  await boss.stop({ graceful: false });
}
main().finally(() => pool.end());
