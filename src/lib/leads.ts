import { LEAD_THRESHOLD } from "./scoring";

/** Lead list filters, shared by the results page and the CSV export so both always match. */
export type LeadTab = "website" | "marketing" | "all" | "ads" | "meta";
export type LeadFilters = {
  tab: LeadTab;
  q: string;
  phone: boolean;
  email: boolean;
  chains: boolean;
  status: "" | "none" | "social_only" | "has_site" | "broken";
  page: number;
};

export const PAGE_SIZE = 50;

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseLeadFilters(sp: Params): LeadFilters {
  const tab = one(sp.tab);
  const status = one(sp.status);
  return {
    tab: tab === "marketing" || tab === "all" || tab === "ads" || tab === "meta" ? tab : "website",
    q: one(sp.q).trim().slice(0, 80),
    phone: one(sp.phone) === "1",
    email: one(sp.email) === "1",
    chains: one(sp.chains) === "1",
    status: (["none", "social_only", "has_site", "broken"] as const).find((s) => s === status) ?? "",
    page: Math.max(1, Math.min(1000, Number.parseInt(one(sp.page), 10) || 1)),
  };
}

export function filtersToQuery(f: LeadFilters, overrides: Partial<LeadFilters> = {}): string {
  const m = { ...f, ...overrides };
  const p = new URLSearchParams();
  if (m.tab !== "website") p.set("tab", m.tab);
  if (m.q) p.set("q", m.q);
  if (m.phone) p.set("phone", "1");
  if (m.email) p.set("email", "1");
  if (m.chains) p.set("chains", "1");
  if (m.status) p.set("status", m.status);
  if (m.page > 1) p.set("page", String(m.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** WHERE + ORDER BY for a search's leads. Values are bound parameters; $1 is the search id. */
export function leadQuery(searchId: string, f: LeadFilters) {
  const values: unknown[] = [searchId];
  const where = ["b.search_id = $1"];
  let order = "b.name";

  if (f.tab === "website") {
    where.push(`b.website_score >= ${LEAD_THRESHOLD}`);
    order = "b.website_score DESC, (b.phone IS NULL), b.name";
  } else if (f.tab === "marketing") {
    where.push(`b.marketing_score >= ${LEAD_THRESHOLD}`);
    order = "b.marketing_score DESC, (b.phone IS NULL), b.name";
  } else if (f.tab === "meta") {
    where.push("b.meta_score IS NOT NULL");
    order = "b.meta_score DESC, b.name";
  }
  if (!f.chains && f.tab !== "all") where.push("NOT b.is_chain");
  if (f.q) {
    values.push(`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where.push(`(b.name ILIKE $${values.length} OR b.category ILIKE $${values.length} OR b.address ILIKE $${values.length})`);
  }
  if (f.phone) where.push("b.phone IS NOT NULL");
  if (f.email) where.push("b.email IS NOT NULL");
  if (f.status === "broken") where.push("a.reachability IN ('down', 'dns_error', 'timeout', 'parked', 'ssl_error', 'invalid_url')");
  else if (f.status) {
    values.push(f.status);
    where.push(`b.website_status = $${values.length}`);
  }
  return { where: where.join(" AND "), order, values };
}
