import type { PgBoss } from "pg-boss";
import { pool } from "../../src/lib/db";
import { CUSTOM_NICHE, getNiche } from "../../src/lib/niches";
import { AUDIT_QUEUE, REFRESH_QUEUE } from "../../src/lib/queue-names";
import { searchOsm } from "../sources/osm";
import { getRelease, searchOverture } from "../sources/overture";
import type { BBox } from "../sources/geocode";
import type { RawPlace } from "../sources/types";
import { hostOf, isSocialHost } from "../merge";

/**
 * Monthly "did they get a website?" check. When Overture publishes a new release, each search is re-read from
 * OpenStreetMap + Overture (same area, same niche) and every business is matched by its stable source ids
 * (Overture GERS ids, OSM ids). A real website that wasn't there before raises a "new_website" alert.
 */
export async function refreshSweep(boss: PgBoss): Promise<void> {
  const release = await getRelease();
  const { rows } = await pool.query<{ id: string }>(
    "SELECT id FROM searches WHERE status = 'done' AND bbox IS NOT NULL AND (refreshed_release IS DISTINCT FROM $1)",
    [release],
  );
  for (const r of rows) await boss.send(REFRESH_QUEUE, { searchId: r.id });
}

export async function refreshSearch(boss: PgBoss, searchId: string): Promise<void> {
  const { rows } = await pool.query<{ niche: string; custom_keyword: string | null; bbox: BBox; refreshed_release: string | null }>(
    "SELECT niche, custom_keyword, bbox, refreshed_release FROM searches WHERE id = $1",
    [searchId],
  );
  const s = rows[0];
  if (!s?.bbox) return;
  const release = await getRelease();
  if (s.refreshed_release === release) return;

  const niche = s.niche === CUSTOM_NICHE ? null : getNiche(s.niche);
  const keyword = s.niche === CUSTOM_NICHE ? s.custom_keyword : null;
  const raw: RawPlace[] = [];
  let anyOk = false;
  try {
    raw.push(...(await searchOsm(s.bbox, niche?.osm ?? [], keyword)));
    anyOk = true;
  } catch {
    /* one source down is fine */
  }
  try {
    raw.push(...(await searchOverture(s.bbox, niche?.overture ?? [], keyword, async () => {})));
    anyOk = true;
  } catch {
    /* idem */
  }
  if (!anyOk) return; // try again next time

  const byId = new Map(raw.map((p) => [`${p.source}:${p.sourceId}`, p]));
  const biz = await pool.query<{ id: string; website: string | null; website_status: string; source_ids: Record<string, string[]> }>(
    "SELECT id, website, website_status, source_ids FROM businesses WHERE search_id = $1",
    [searchId],
  );
  const toAudit: string[] = [];
  for (const b of biz.rows) {
    const fresh = Object.entries(b.source_ids ?? {}).flatMap(([src, ids]) => ids.map((i) => byId.get(`${src}:${i}`))).filter((p): p is RawPlace => !!p);
    const site = fresh.flatMap((p) => p.websites).find((w) => {
      const h = hostOf(w);
      return h && !isSocialHost(h);
    });
    if (!site) continue;
    const newHost = hostOf(site);
    const oldHost = b.website ? hostOf(b.website) : null;
    const url = /^https?:\/\//i.test(site) ? site : `https://${site}`;
    if (b.website_status !== "has_site") {
      await pool.query("UPDATE businesses SET website = $2, website_status = 'has_site' WHERE id = $1", [b.id, url]);
      await pool.query("INSERT INTO alerts (business_id, kind, detail) VALUES ($1, 'new_website', $2)", [
        b.id, `They now have a website: ${newHost}. Pitch marketing, or a redesign if it's weak.`,
      ]);
      toAudit.push(b.id);
    } else if (oldHost && newHost && oldHost !== newHost) {
      await pool.query("UPDATE businesses SET website = $2 WHERE id = $1", [b.id, url]);
      await pool.query("INSERT INTO alerts (business_id, kind, detail) VALUES ($1, 'website_changed', $2)", [
        b.id, `Website moved: ${oldHost} → ${newHost}.`,
      ]);
      toAudit.push(b.id);
    }
  }
  if (toAudit.length) {
    await pool.query(
      `INSERT INTO audits (business_id, status) SELECT unnest($1::uuid[]), 'pending' ON CONFLICT (business_id) DO UPDATE SET status = 'pending'`,
      [toAudit],
    );
    await boss.insert(AUDIT_QUEUE, toAudit.map((id) => ({ data: { businessId: id } })));
  }
  await pool.query("UPDATE searches SET refreshed_release = $2, refreshed_at = now() WHERE id = $1", [searchId, release]);
}

/** Weekly: re-check the websites of leads we care about (in the pipeline, or hot), which raises change alerts. */
export async function changeSweep(boss: PgBoss): Promise<number> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM businesses
     WHERE website_status = 'has_site'
       AND (stage IN ('contacted', 'replied', 'meeting', 'proposal')
            OR (stage = 'new' AND NOT is_chain AND greatest(coalesce(website_score, 0), coalesce(marketing_score, 0)) >= 70))
       AND (last_change_check IS NULL OR last_change_check < now() - interval '6 days')
     ORDER BY last_change_check NULLS FIRST LIMIT 400`,
  );
  if (rows.length) await boss.insert(AUDIT_QUEUE, rows.map((r) => ({ data: { businessId: r.id } })));
  return rows.length;
}
