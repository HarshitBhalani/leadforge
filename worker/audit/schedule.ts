import type { PgBoss } from "pg-boss";
import { pool } from "../../src/lib/db";
import { AUDIT_QUEUE, AUTO_SPEEDTESTS_PER_SEARCH, SPEED_QUEUE } from "../../src/lib/queue-names";
import { rescore } from "./run";
import { enrichContacts } from "../enrich/contacts";
import { scanAds } from "../ads/scan";

/** After a search: score the no-website businesses right away and queue a website audit for the rest. */
export async function enqueueAudits(boss: PgBoss, searchId: string): Promise<number> {
  const { rows } = await pool.query<{ id: string; website_status: string }>(
    "SELECT id, website_status FROM businesses WHERE search_id = $1",
    [searchId],
  );
  const withSite = rows.filter((r) => r.website_status === "has_site");
  for (const r of rows.filter((r) => r.website_status !== "has_site")) {
    await rescore(r.id);
    await enrichContacts(r.id);
    await scanAds(r.id); // no website: socials from the listing only, no browser
  }

  if (withSite.length) {
    await pool.query(
      `INSERT INTO audits (business_id, status) SELECT unnest($1::uuid[]), 'pending'
       ON CONFLICT (business_id) DO UPDATE SET status = 'pending'`,
      [withSite.map((r) => r.id)],
    );
    for (let i = 0; i < withSite.length; i += 500) {
      await boss.insert(
        AUDIT_QUEUE,
        withSite.slice(i, i + 500).map((r) => ({ data: { businessId: r.id }, singletonKey: `audit-${r.id}` })),
      );
    }
  }
  return withSite.length;
}

/** When the last audit of a search finishes, queue speed tests for its best website leads (once per search). */
export async function maybeQueueSpeedTests(boss: PgBoss, businessId: string): Promise<void> {
  const { rows } = await pool.query<{ search_id: string; open: number }>(
    `SELECT b.search_id,
            (SELECT count(*)::int FROM audits a2 JOIN businesses b2 ON b2.id = a2.business_id
             WHERE b2.search_id = b.search_id AND a2.status IN ('pending', 'running')) AS open
     FROM businesses b WHERE b.id = $1`,
    [businessId],
  );
  const r = rows[0];
  if (!r || r.open > 0) return;

  const claim = await pool.query(
    "UPDATE searches SET speedtests_queued = true WHERE id = $1 AND NOT speedtests_queued RETURNING id",
    [r.search_id],
  );
  if (!claim.rowCount) return;

  const top = await pool.query<{ id: string }>(
    `SELECT b.id FROM businesses b JOIN audits a ON a.business_id = b.id
     WHERE b.search_id = $1 AND a.reachability = 'ok' AND a.lighthouse_status = 'none' AND NOT b.is_chain
     ORDER BY greatest(coalesce(b.website_score, 0), coalesce(b.marketing_score, 0)) DESC
     LIMIT $2`,
    [r.search_id, AUTO_SPEEDTESTS_PER_SEARCH],
  );
  await queueSpeedTests(boss, top.rows.map((x) => x.id));
}

export async function queueSpeedTests(boss: PgBoss, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await pool.query("UPDATE audits SET lighthouse_status = 'queued', lighthouse_error = NULL WHERE business_id = ANY($1::uuid[])", [ids]);
  await boss.insert(SPEED_QUEUE, ids.map((id) => ({ data: { businessId: id }, singletonKey: `speed-${id}` })));
}
