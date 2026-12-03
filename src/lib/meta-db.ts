/**
 * Meta Ads mode: load a lead's facts from the DB and store its score. Used by the worker (after a scan)
 * and by server actions (after a manual Ad Library check). Not imported by client components.
 */
import { pool } from "./db";
import { META_NICHES, metaScore, type MetaFacts, type MetaSender, type MetaStatus, type Trust } from "./meta";

type Row = {
  niche: string | null; name: string; category: string | null; country_code: string | null; is_chain: boolean; phone: string | null;
  meta_status: MetaStatus; meta_ad_count: number | null; meta_founder: string | null; meta_fb_page: string | null;
  reachability: string | null; https: boolean | null; has_viewport: boolean | null; lighthouse: { performance?: number } | null;
  scan_status: string | null; shop: string | null; products: number | null; trust: Trust | null; pixels: string[] | null; analytics: string[] | null;
  socials: Record<string, string> | null; founder: string | null; email: string | null; mx_ok: boolean | null;
};

/** Columns + joins (aliases b, a, s, c) that metaFactsOf() needs. Callers add WHERE/ORDER and may select more. */
export const META_FACTS_SELECT = `(SELECT niche FROM searches WHERE id = b.search_id) AS niche, b.name, b.category, b.country_code, b.is_chain, b.phone, b.meta_status, b.meta_ad_count, b.meta_founder, b.meta_fb_page,
            a.reachability, a.https, a.has_viewport, a.lighthouse,
            s.status AS scan_status, s.shop, s.products, s.trust, s.pixels, s.analytics, s.socials, s.founder,
            c.value AS email, c.mx_ok`;
export const META_FACTS_FROM = `FROM businesses b
     LEFT JOIN audits a ON a.business_id = b.id
     LEFT JOIN ad_scans s ON s.business_id = b.id
     LEFT JOIN LATERAL (
       SELECT value, mx_ok FROM contacts WHERE business_id = b.id AND kind = 'email' AND NOT bounced
       ORDER BY (mx_ok IS NOT FALSE) DESC, confidence DESC LIMIT 1
     ) c ON true`;
export type MetaFactsRow = Row;

export async function loadMetaFacts(businessId: string): Promise<MetaFacts | null> {
  const { rows } = await pool.query<Row>(`SELECT ${META_FACTS_SELECT} ${META_FACTS_FROM} WHERE b.id = $1`, [businessId]);
  return rows[0] ? metaFactsOf(rows[0]) : null;
}

/** Map a row selected with META_FACTS_SELECT / META_FACTS_FROM to MetaFacts. */
export function metaFactsOf(r: Row): MetaFacts {
  const socials = { ...(r.socials ?? {}) };
  if (r.meta_fb_page) socials.facebook = r.meta_fb_page; // confirmed by hand wins
  return {
    nicheFit: r.niche === "custom" || (META_NICHES as readonly string[]).includes(r.niche ?? ""), name: r.name, category: r.category, countryCode: r.country_code, isChain: r.is_chain,
    reachable: r.reachability === "ok", https: r.https, hasViewport: r.has_viewport,
    performance: typeof r.lighthouse?.performance === "number" ? r.lighthouse.performance : null,
    scanned: r.scan_status === "done", shop: r.shop, products: r.products, trust: r.trust ?? {}, pixels: r.pixels ?? [], analytics: r.analytics ?? [],
    socials, email: r.email, emailMxOk: r.mx_ok, phone: r.phone, founder: r.meta_founder || r.founder,
    status: r.meta_status, adCount: r.meta_ad_count,
  };
}

/** Recompute and store meta_score / meta_priority. NULL score = not a fit. */
export async function recomputeMetaScore(businessId: string): Promise<void> {
  const f = await loadMetaFacts(businessId);
  if (!f) return;
  const s = metaScore(f);
  await pool.query("UPDATE businesses SET meta_score = $2, meta_priority = $3 WHERE id = $1", [
    businessId, s.fit ? s.total : null, s.fit ? s.priority : null,
  ]);
}

export async function loadMetaSender(userId: string): Promise<MetaSender> {
  const r = (await pool.query<{ sender_name: string; sender_title: string; website: string; portfolio_url: string; meta_proof: string }>(
    "SELECT sender_name, sender_title, website, portfolio_url, meta_proof FROM sender_settings WHERE user_id = $1",
    [userId],
  )).rows[0];
  return {
    name: r?.sender_name ?? "", title: r?.sender_title ?? "", website: r?.website ?? "", portfolio: r?.portfolio_url ?? "",
    proof: (r?.meta_proof ?? "").split("\n").map((l) => l.trim()).filter(Boolean),
  };
}
