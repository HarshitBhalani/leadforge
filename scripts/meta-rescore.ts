// Recompute Meta Ads lead scores (e.g. after changing the scoring rules).
// Usage: npm run meta:rescore            (all businesses)
//        npm run meta:rescore -- <search-id>
import { pool } from "../src/lib/db";
import { recomputeMetaScore } from "../src/lib/meta-db";

async function main() {
  const id = process.argv[2];
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Usage: npm run meta:rescore -- [search-id]");
  const { rows } = await pool.query<{ id: string }>(
    id ? "SELECT id FROM businesses WHERE search_id = $1" : "SELECT id FROM businesses",
    id ? [id] : [],
  );
  let n = 0;
  for (const r of rows) {
    await recomputeMetaScore(r.id);
    if (++n % 500 === 0) console.log(`${n}/${rows.length}`);
  }
  console.log(`Rescored ${n} businesses.`);
}
main().finally(() => pool.end());
