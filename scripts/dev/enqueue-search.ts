// Dev tool: queue a full search (search -> audits -> speed tests) as the first user, like the UI does.
// Usage: npx tsx --env-file=.env scripts/dev/enqueue-search.ts <niche-key> "<City, Country>"
import { PgBoss } from "pg-boss";
import { pool } from "../../src/lib/db";
import { SEARCH_QUEUE } from "../../src/lib/queue-names";

async function main() {
  const [niche, location] = process.argv.slice(2);
  if (!niche || !location) throw new Error("Usage: enqueue-search.ts <niche-key> \"<City, Country>\"");
  const u = await pool.query<{ id: string }>('SELECT id FROM "user" ORDER BY "createdAt" LIMIT 1');
  if (!u.rows[0]) throw new Error("Create a user first: npm run user:create");
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO searches (created_by, niche, location_query, progress) VALUES ($1, $2, $3, 'Waiting for the worker...') RETURNING id",
    [u.rows[0].id, niche, location],
  );
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, supervise: false, schedule: false, migrate: false });
  await boss.start();
  await boss.send(SEARCH_QUEUE, { searchId: rows[0].id });
  await boss.stop({ graceful: false });
  console.log(rows[0].id);
}
main().finally(() => pool.end());
