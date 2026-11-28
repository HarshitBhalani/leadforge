// Rebuild the contacts of every business in a search (or all searches) from stored data. No website fetching.
// Usage: npm run contacts:rebuild -- [search-id]
import { pool } from "../src/lib/db";
import { enrichContacts } from "../worker/enrich/contacts";

async function main() {
  const id = process.argv[2];
  const { rows } = await pool.query<{ id: string }>(
    id ? "SELECT id FROM businesses WHERE search_id = $1" : "SELECT id FROM businesses",
    id ? [id] : [],
  );
  let n = 0;
  for (const r of rows) {
    await enrichContacts(r.id);
    if (++n % 100 === 0) console.log(`${n}/${rows.length}`);
  }
  console.log(`Rebuilt contacts for ${n} businesses.`);
}
main().finally(() => pool.end());
