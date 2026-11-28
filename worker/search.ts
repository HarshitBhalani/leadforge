import { pool } from "../src/lib/db";
import { CUSTOM_NICHE, getNiche } from "../src/lib/niches";
import { geocode } from "./sources/geocode";
import { searchOsm } from "./sources/osm";
import { getRelease, searchOverture } from "./sources/overture";
import type { RawPlace } from "./sources/types";
import { hostOf, mergePlaces, nameKey } from "./merge";

type SearchRow = { id: string; niche: string; custom_keyword: string | null; location_query: string; status: string };

async function setProgress(id: string, progress: string) {
  console.log(`[search ${id.slice(0, 8)}] ${progress}`);
  await pool.query("UPDATE searches SET progress = $2 WHERE id = $1", [id, progress]);
}

export async function runSearch(searchId: string): Promise<void> {
  const { rows } = await pool.query<SearchRow>(
    "SELECT id, niche, custom_keyword, location_query, status FROM searches WHERE id = $1",
    [searchId],
  );
  const search = rows[0];
  if (!search) return; // deleted meanwhile
  if (search.status === "done") return;

  await pool.query("UPDATE searches SET status = 'running', started_at = now(), error = NULL WHERE id = $1", [searchId]);

  try {
    const niche = search.niche === CUSTOM_NICHE ? null : getNiche(search.niche);
    const keyword = search.niche === CUSTOM_NICHE ? search.custom_keyword : null;
    if (!niche && !keyword) throw new Error(`Unknown niche "${search.niche}".`);

    await setProgress(searchId, "Finding the city boundary (OpenStreetMap)...");
    const geo = await geocode(search.location_query);
    await pool.query("UPDATE searches SET location_label = $2, country_code = $3, bbox = $4 WHERE id = $1", [
      searchId,
      geo.label,
      geo.countryCode,
      JSON.stringify(geo.bbox),
    ]);

    const all: RawPlace[] = [];
    const sourceCounts: Record<string, number | string> = {};
    const errors: string[] = [];

    await setProgress(searchId, "Searching OpenStreetMap...");
    try {
      const osm = await searchOsm(geo.bbox, niche?.osm ?? [], keyword);
      all.push(...osm);
      sourceCounts.osm = osm.length;
    } catch (e) {
      sourceCounts.osm = "failed";
      errors.push(e instanceof Error ? e.message : String(e));
    }

    await setProgress(searchId, "Searching Overture Maps...");
    try {
      const ov = await searchOverture(geo.bbox, niche?.overture ?? [], keyword, (m) => setProgress(searchId, m));
      all.push(...ov);
      sourceCounts.overture = ov.length;
      await pool.query("UPDATE searches SET refreshed_release = $2, refreshed_at = now() WHERE id = $1", [searchId, await getRelease()]);
    } catch (e) {
      sourceCounts.overture = "failed";
      errors.push(e instanceof Error ? e.message : String(e));
    }

    if (errors.length === 2) throw new Error(errors.join(" | "));

    await setProgress(searchId, `Merging ${all.length} records...`);
    const merged = mergePlaces(all).filter((b) => b.operatingStatus !== "closed");

    // Chains: the same name or the same website domain 3+ times in one city.
    const nameCount = new Map<string, number>();
    const hostCount = new Map<string, number>();
    for (const b of merged) {
      const nk = nameKey(b.name);
      if (nk) nameCount.set(nk, (nameCount.get(nk) ?? 0) + 1);
      const h = b.website ? hostOf(b.website) : null;
      if (h) hostCount.set(h, (hostCount.get(h) ?? 0) + 1);
    }
    const isChain = (b: (typeof merged)[number]) =>
      (nameCount.get(nameKey(b.name)) ?? 0) >= 3 || (!!b.website && (hostCount.get(hostOf(b.website) ?? "") ?? 0) >= 3);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM businesses WHERE search_id = $1", [searchId]); // safe on retry
      for (const b of merged) {
        await client.query(
          `INSERT INTO businesses (search_id, name, category, address, city, region, postcode, country_code, lat, lng,
             phone, email, website, website_status, socials, sources, source_ids, confidence, operating_status, is_chain, name_local)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
          [
            searchId, b.name, b.category, b.address, b.city, b.region, b.postcode, b.countryCode ?? geo.countryCode,
            b.lat, b.lng, b.phone, b.email, b.website, b.websiteStatus, b.socials, b.sources,
            JSON.stringify(b.sourceIds), b.confidence, b.operatingStatus, isChain(b), b.nameLocal,
          ],
        );
      }
      const noSite = merged.filter((b) => b.websiteStatus !== "has_site").length;
      await client.query(
        `UPDATE searches SET status = 'done', finished_at = now(), result_count = $2, no_site_count = $3,
           source_counts = $4, progress = $5, error = $6 WHERE id = $1`,
        [
          searchId,
          merged.length,
          noSite,
          JSON.stringify(sourceCounts),
          `Done: ${merged.length} businesses, ${noSite} without a real website.`,
          errors.length ? `Partial: ${errors.join(" | ")}` : null,
        ],
      );
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await pool.query(
      "UPDATE searches SET status = 'failed', finished_at = now(), error = $2, progress = NULL WHERE id = $1",
      [searchId, msg.slice(0, 1000)],
    );
    console.error(`[search ${searchId.slice(0, 8)}] failed:`, msg);
    // Not rethrown: a bad city name should not be retried. Network blips are handled per source.
  }
}
