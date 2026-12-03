/** Meta Ads lead sheet (24 SHEET_COLUMNS) as CSV for Google Sheets import. Server only. */
import { pool } from "./db";
import {
  categoryOf, metaEmail, metaLibraryUrl, observations, recommendedOffer, PRIORITY_LABEL, SHEET_COLUMNS, SHEET_STATUS,
  type Priority,
} from "./meta";
import { META_FACTS_FROM, META_FACTS_SELECT, loadMetaSender, metaFactsOf, type MetaFactsRow } from "./meta-db";

/** Quote a CSV cell and neutralise spreadsheet formulas (=, +, -, @ at the start). */
function cell(v: unknown): string {
  let s = v == null ? "" : Array.isArray(v) ? v.join(" ") : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

type Row = MetaFactsRow & {
  id: string; website: string | null; final_url: string | null; meta_creative_notes: string | null; meta_notes: string | null;
  meta_score: number; meta_priority: Priority | null; stage: string; next_followup: string | null;
};

const NF = "Not Found";
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One query for all rows (no N+1), mapped with the same metaFactsOf() the scorer uses. */
export async function metaSheetCsv(searchId: string, userId: string): Promise<{ text: string; rows: number }> {
  const { rows } = await pool.query<Row>(
    `SELECT ${META_FACTS_SELECT}, b.id, b.website, a.final_url, b.meta_creative_notes, b.meta_notes, b.meta_score, b.meta_priority,
            b.stage, to_char(b.next_followup, 'YYYY-MM-DD') AS next_followup
     ${META_FACTS_FROM}
     WHERE b.search_id = $1 AND b.meta_score IS NOT NULL
     ORDER BY b.meta_score DESC, b.name`,
    [searchId],
  );
  const sender = await loadMetaSender(userId);

  const lines = rows.map((r) => {
    const f = metaFactsOf(r);
    const cat = categoryOf(f.status);
    const obs = observations(f);
    const founder = f.founder?.trim() || null;
    const email = metaEmail(f, sender, founder ? founder.split(/\s+/)[0] : null);
    const values: unknown[] = [
      `LF-${r.id.slice(0, 8)}`,
      r.name,
      r.final_url || r.website,
      r.country_code,
      r.category,
      founder ?? NF,
      f.email ?? NF,
      f.socials.linkedin || NF,
      f.socials.instagram || NF,
      f.socials.facebook || NF,
      metaLibraryUrl(r.name, r.country_code),
      SHEET_STATUS[cat],
      cat === "A" && r.meta_ad_count != null ? r.meta_ad_count : "",
      r.meta_creative_notes,
      obs.website.join(" | "),
      obs.opportunities.join(" | "),
      recommendedOffer(cat),
      r.meta_score,
      r.meta_priority ? PRIORITY_LABEL[r.meta_priority] : "",
      email?.subject ?? "",
      email?.body ?? "",
      title(r.stage),
      r.next_followup,
      r.meta_notes,
    ];
    return values.map(cell).join(",");
  });
  const head = SHEET_COLUMNS.map(cell).join(",");
  return { text: [head, ...lines].join("\r\n"), rows: rows.length };
}
