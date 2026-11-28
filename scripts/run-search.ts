// Dev tool: run one search directly, without the web app or queue.
// Usage: npm run search:run -- <niche-key> "<City, State, Country>"
import { pool } from "../src/lib/db";
import { runSearch } from "../worker/search";

async function main() {
  const [niche, location] = process.argv.slice(2);
  if (!niche || !location) throw new Error('Usage: npm run search:run -- dentist "Austin, Texas, USA"');
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO searches (created_by, niche, location_query) VALUES ('cli', $1, $2) RETURNING id",
    [niche, location],
  );
  const t = Date.now();
  await runSearch(rows[0].id);
  const s = await pool.query("SELECT status, result_count, no_site_count, source_counts, error, progress FROM searches WHERE id = $1", [rows[0].id]);
  console.log({ id: rows[0].id, seconds: Math.round((Date.now() - t) / 1000), ...s.rows[0] });
}
main().finally(() => pool.end());
