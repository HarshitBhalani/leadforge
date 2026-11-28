import { pool } from "../../src/lib/db";
import type { Issue } from "../../src/lib/scoring";
import type { LeadFacts, Sender } from "../../src/lib/outreach";
import { hostOf } from "../merge";

export type LeadRow = {
  id: string; name: string; name_local: string | null; niche: string; city: string | null; address: string | null;
  country_code: string | null; phone: string | null; website_status: LeadFacts["websiteStatus"]; website: string | null;
  socials: string[]; website_score: number | null; marketing_score: number | null; created_by: string;
  reachability: string | null; final_url: string | null; issues: Issue[] | null; site_socials: string[] | null;
};

export async function loadLead(id: string): Promise<LeadRow | null> {
  const { rows } = await pool.query<LeadRow>(
    `SELECT b.id, b.name, b.name_local, s.niche, b.city, b.address, b.country_code, b.phone, b.website_status, b.website,
            b.socials, b.website_score, b.marketing_score, s.created_by, a.reachability, a.final_url, a.issues, a.site_socials
     FROM businesses b JOIN searches s ON s.id = b.search_id LEFT JOIN audits a ON a.business_id = b.id WHERE b.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function loadSender(userId: string): Promise<Sender> {
  const { rows } = await pool.query<Sender>("SELECT * FROM sender_settings WHERE user_id = $1", [userId]);
  return rows[0] ?? { sender_name: "", agency_name: "", email: "", phone: "", website: "", postal_address: "", portfolio_url: "" };
}

export function toFacts(l: LeadRow, hasMockup: boolean): LeadFacts {
  const socials = [...(l.socials ?? []), ...(l.site_socials ?? [])];
  return {
    name: l.name,
    niche: l.niche,
    city: l.city,
    countryCode: l.country_code,
    websiteStatus: l.website_status,
    reachability: l.reachability,
    websiteHost: hostOf(l.final_url ?? l.website ?? "") ?? null,
    socialHosts: [...new Set(socials.map((s) => hostOf(s)).filter((h): h is string => !!h))],
    issues: l.issues ?? [],
    websiteScore: l.website_score,
    marketingScore: l.marketing_score,
    hasMockup,
  };
}
