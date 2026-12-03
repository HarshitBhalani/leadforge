import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getNiche } from "@/lib/niches";
import { LEAD_THRESHOLD, type Issue } from "@/lib/scoring";
import { phoneForCountry, telForCountry } from "@/lib/format";
import { PAGE_SIZE, filtersToQuery, leadQuery, parseLeadFilters, type LeadFilters } from "@/lib/leads";
import { STAGE_LABEL, STAGE_TONE, type Stage } from "@/lib/crm";
import { Header } from "@/components/header";
import { AutoRefresh } from "@/components/auto-refresh";
import {
  Badge, EmptyState, IssueChip, ScoreBar, ScorePill, StatCard, StatusBadge, Tabs, WebsiteBadge,
  button, buttonGhost, card, cardPad, input, link,
} from "@/components/ui";
import { deleteSearch } from "../../actions";
import { AdsTab } from "./ads-tab";
import { MetaTab } from "./meta-tab";
import { speedTestMore } from "../../leads/actions";

type Search = {
  id: string; niche: string; custom_keyword: string | null; location_query: string; location_label: string | null;
  status: string; progress: string | null; error: string | null; source_counts: Record<string, number | string>;
};
type Lead = {
  id: string; name: string; category: string | null; city: string | null; phone: string | null; email: string | null;
  website: string | null; website_status: string; is_chain: boolean; country_code: string | null; stage: Stage; website_score: number | null; marketing_score: number | null;
  reachability: string | null; issues: Issue[] | null; audit_status: string | null;
};

const host = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

export default async function SearchPage(props: PageProps<"/searches/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  if (!z.uuid().safeParse(id).success) notFound();
  const rawSp = await props.searchParams;
  const f = parseLeadFilters(rawSp);

  const s = await pool.query<Search>(
    `SELECT id, niche, custom_keyword, location_query, location_label, status, progress, error, source_counts
     FROM searches WHERE id = $1`,
    [id],
  );
  const search = s.rows[0];
  if (!search) notFound();

  const [statsQ, auditQ] = await Promise.all([
    pool.query<{ total: number; nosite: number; web: number; mkt: number; chains: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE website_status <> 'has_site')::int AS nosite,
              count(*) FILTER (WHERE website_score >= ${LEAD_THRESHOLD} AND NOT is_chain)::int AS web,
              count(*) FILTER (WHERE marketing_score >= ${LEAD_THRESHOLD} AND NOT is_chain)::int AS mkt,
              count(*) FILTER (WHERE is_chain)::int AS chains
       FROM businesses WHERE search_id = $1`,
      [id],
    ),
    pool.query<{ sites: number; open: number; broken: number; lh_done: number; lh_open: number }>(
      `SELECT count(*)::int AS sites,
              count(*) FILTER (WHERE a.status IN ('pending', 'running'))::int AS open,
              count(*) FILTER (WHERE a.reachability IN ('down', 'dns_error', 'timeout', 'parked', 'ssl_error', 'invalid_url'))::int AS broken,
              count(*) FILTER (WHERE a.lighthouse_status = 'done')::int AS lh_done,
              count(*) FILTER (WHERE a.lighthouse_status IN ('queued', 'running'))::int AS lh_open
       FROM businesses b JOIN audits a ON a.business_id = b.id
       WHERE b.search_id = $1 AND b.website_status = 'has_site'`,
      [id],
    ),
  ]);
  const st = statsQ.rows[0];
  const au = auditQ.rows[0];

  const q = leadQuery(id, f);
  const [leadsQ, countQ] = await Promise.all([
    pool.query<Lead>(
      `SELECT b.id, b.name, b.category, b.city, b.country_code, b.stage, b.phone, b.email, b.website, b.website_status, b.is_chain,
              b.website_score, b.marketing_score, a.reachability, a.issues, a.status AS audit_status
       FROM businesses b LEFT JOIN audits a ON a.business_id = b.id
       WHERE ${q.where} ORDER BY ${q.order} LIMIT ${PAGE_SIZE} OFFSET ${(f.page - 1) * PAGE_SIZE}`,
      q.values,
    ),
    pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM businesses b LEFT JOIN audits a ON a.business_id = b.id WHERE ${q.where}`,
      q.values,
    ),
  ]);
  const leads = leadsQ.rows;
  const total = countQ.rows[0].n;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const searching = search.status === "queued" || search.status === "running";
  const auditing = au.open > 0;
  const active = searching || auditing || au.lh_open > 0;
  const title = search.custom_keyword ?? getNiche(search.niche)?.label ?? search.niche;
  const auditedPct = au.sites ? Math.round(((au.sites - au.open) / au.sites) * 100) : 100;
  const area = f.tab === "marketing" ? "marketing" : f.tab === "website" ? "website" : null;
  const tabHref = (tab: LeadFilters["tab"]) => `/searches/${id}${filtersToQuery(f, { tab, page: 1 })}`;

  return (
    <>
      <Header email={user.email} />
      <AutoRefresh active={active} seconds={5} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">← All searches</Link>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight">{title} <span className="text-zinc-400">in</span> {search.location_query}</h1>
              {search.location_label && <p className="mt-0.5 truncate text-sm text-zinc-500">{search.location_label}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={search.status} />
                {Object.entries(search.source_counts).map(([src, n]) => (
                  <Badge key={src} tone={n === "failed" ? "red" : "gray"}>{src === "osm" ? "OpenStreetMap" : src === "overture" ? "Overture" : src}: {n}</Badge>
                ))}
                {st.chains > 0 && <Badge tone="violet">{st.chains} chain branches hidden</Badge>}
              </div>
            </div>
            <div className="flex gap-2">
              {search.status === "done" && (
                <a className={buttonGhost} href={`/api/searches/${id}/export${filtersToQuery(f, { page: 1 })}`}>Export CSV</a>
              )}
              {!active && (
                <form action={deleteSearch}>
                  <input type="hidden" name="id" value={id} />
                  <button className={`${buttonGhost} text-red-600 dark:text-red-400`}>Delete</button>
                </form>
              )}
            </div>
          </div>
        </div>

        {searching && (
          <div className={`${cardPad} flex items-center gap-3`}>
            <span className="size-2.5 animate-pulse rounded-full bg-blue-600" />
            <span className="text-sm">{search.progress ?? "Working..."}</span>
          </div>
        )}
        {search.error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">{search.error}</div>
        )}

        {search.status === "done" && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Businesses found" value={st.total} hint={`${au.sites} with a website`} />
              <StatCard label="No real website" value={st.nosite + au.broken} tone="red" hint={`${st.nosite} none / social only · ${au.broken} broken`} />
              <StatCard label="Website leads" value={st.web} tone="red" hint={`score ${LEAD_THRESHOLD}+`} />
              <StatCard label="Marketing leads" value={st.mkt} tone="amber" hint={`score ${LEAD_THRESHOLD}+`} />
            </div>

            {(auditing || au.lh_open > 0 || au.sites > 0) && (
              <div className={`${cardPad} grid gap-5 sm:grid-cols-2`}>
                <div>
                  <div className="mb-2 flex justify-between text-sm">
                    <span className="font-medium">Website audits</span>
                    <span className="tabular-nums text-zinc-500">{au.sites - au.open} / {au.sites}</span>
                  </div>
                  <ScoreBar value={auditedPct} tone={auditing ? "blue" : "green"} />
                  <p className="mt-2 text-xs text-zinc-500">{auditing ? "Checking each website: SSL, mobile, SEO, tech, booking..." : "All websites checked."}</p>
                </div>
                <div>
                  <div className="mb-2 flex justify-between text-sm">
                    <span className="font-medium">Speed tests (Lighthouse, mobile)</span>
                    <span className="tabular-nums text-zinc-500">{au.lh_done} done{au.lh_open ? ` · ${au.lh_open} waiting` : ""}</span>
                  </div>
                  <ScoreBar value={au.lh_done} max={Math.max(1, au.lh_done + au.lh_open)} tone={au.lh_open ? "blue" : "green"} />
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-zinc-500">
                    <span>{au.lh_open ? "About 20 s per site, one at a time." : "Top leads are tested automatically after the audits."}</span>
                    {!auditing && !au.lh_open && (
                      <form action={speedTestMore}>
                        <input type="hidden" name="searchId" value={id} />
                        <button className={`${buttonGhost} text-xs`}>Test 20 more</button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            )}

            <section className={card}>
              <div className="px-4 pt-2 sm:px-6">
                <Tabs
                  items={[
                    { href: tabHref("website"), label: "Website leads", count: st.web, active: f.tab === "website" },
                    { href: tabHref("marketing"), label: "Marketing leads", count: st.mkt, active: f.tab === "marketing" },
                    { href: tabHref("all"), label: "All businesses", count: st.total, active: f.tab === "all" },
                    { href: `/searches/${id}?tab=ads`, label: "Ads & social", active: f.tab === "ads" },
                    { href: `/searches/${id}?tab=meta`, label: "Meta Ads clients", active: f.tab === "meta" },
                  ]}
                />
              </div>

              {f.tab === "ads" ? (
                <AdsTab searchId={id} sp={rawSp} />
              ) : f.tab === "meta" ? (
                <MetaTab searchId={id} sp={rawSp} />
              ) : (
              <>
              <form method="get" className="flex flex-wrap items-end gap-3 border-b border-zinc-100 px-4 py-4 sm:px-6 dark:border-zinc-800">
                {f.tab !== "website" && <input type="hidden" name="tab" value={f.tab} />}
                <label className="min-w-48 flex-1 text-sm">
                  <span className="mb-1 block text-xs font-medium text-zinc-500">Search</span>
                  <input name="q" defaultValue={f.q} placeholder="Name, category or street" className={input} />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-medium text-zinc-500">Website</span>
                  <select name="status" defaultValue={f.status} className={input}>
                    <option value="">Any</option>
                    <option value="none">No website</option>
                    <option value="social_only">Social page only</option>
                    <option value="broken">Broken / dead site</option>
                    <option value="has_site">Has website</option>
                  </select>
                </label>
                <div className="flex flex-wrap items-center gap-4 pb-2 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" name="phone" value="1" defaultChecked={f.phone} className="size-4 accent-blue-600" /> Has phone</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="email" value="1" defaultChecked={f.email} className="size-4 accent-blue-600" /> Has email</label>
                  {f.tab !== "all" && (
                    <label className="flex items-center gap-2"><input type="checkbox" name="chains" value="1" defaultChecked={f.chains} className="size-4 accent-blue-600" /> Include chains</label>
                  )}
                </div>
                <button className={button}>Apply</button>
              </form>

              {leads.length === 0 ? (
                <div className="p-6">
                  <EmptyState title={auditing && f.tab !== "all" ? "Leads appear here as websites are checked" : "No businesses match these filters"}>
                    {auditing ? "This page refreshes automatically." : "Try removing a filter."}
                  </EmptyState>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/60">
                      <tr>
                        <th className="px-4 py-3 sm:pl-6">Score</th>
                        <th className="px-4 py-3">Business</th>
                        <th className="px-4 py-3">Website</th>
                        <th className="px-4 py-3">Why it&apos;s a lead</th>
                        <th className="px-4 py-3 sm:pr-6">Contact</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {leads.map((b) => {
                        const issues = (b.issues ?? []).filter((i) => i.points > 0 && (!area || i.area === area));
                        const h = host(b.website);
                        return (
                          <tr key={b.id} className="align-top transition hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40">
                            <td className="px-4 py-3 sm:pl-6">
                              {f.tab === "all" ? (
                                <div className="flex gap-1.5">
                                  <span title="Website score"><ScorePill score={b.website_score} /></span>
                                  <span title="Marketing score"><ScorePill score={b.marketing_score} /></span>
                                </div>
                              ) : (
                                <ScorePill score={f.tab === "marketing" ? b.marketing_score : b.website_score} />
                              )}
                            </td>
                            <td className="max-w-64 px-4 py-3">
                              <Link href={`/leads/${b.id}`} className="font-medium text-zinc-900 hover:text-blue-600 dark:text-zinc-100 dark:hover:text-blue-400">{b.name}</Link>
                              <div className="mt-0.5 truncate text-xs text-zinc-500">
                                {[b.category?.replace(/_/g, " "), b.city].filter(Boolean).join(" · ")}
                              </div>
                              {(b.is_chain || b.stage !== "new") && (
                                <div className="mt-1 flex gap-1">
                                  {b.stage !== "new" && <Badge tone={STAGE_TONE[b.stage]}>{STAGE_LABEL[b.stage]}</Badge>}
                                  {b.is_chain && <Badge tone="violet">Chain</Badge>}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <WebsiteBadge status={b.website_status} reachability={b.reachability} />
                              {h && <div className="mt-1 max-w-48 truncate text-xs text-zinc-500">{h}</div>}
                              {b.website_status === "has_site" && (b.audit_status === "pending" || b.audit_status === "running") && (
                                <div className="mt-1 text-xs text-blue-600">checking...</div>
                              )}
                            </td>
                            <td className="max-w-88 px-4 py-3">
                              {/* Issues already shown by the Website badge are spelled out as text instead of repeated as chips. */}
                              {(() => {
                                const chips = issues.filter((i) => !BADGE_CODES.has(i.code));
                                const primary = issues.find((i) => BADGE_CODES.has(i.code));
                                return (
                                  <>
                                    {primary && <p className="text-xs text-zinc-600 dark:text-zinc-400">{primary.label}</p>}
                                    {chips.length > 0 && (
                                      <div className={`flex flex-wrap gap-1 ${primary ? "mt-1" : ""}`}>
                                        {chips.slice(0, 3).map((i) => (
                                          <IssueChip key={i.code} severity={i.severity}>{shortLabel(i)}</IssueChip>
                                        ))}
                                        {chips.length > 3 && <Badge>+{chips.length - 3} more</Badge>}
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs sm:pr-6">
                              {b.phone ? <a href={telForCountry(b.phone, b.country_code)} className="block text-zinc-700 hover:underline dark:text-zinc-300">{phoneForCountry(b.phone, b.country_code)}</a> : <span className="block text-zinc-400">no phone</span>}
                              {b.email ? <span className="mt-0.5 block max-w-56 truncate text-zinc-500">{b.email}</span> : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {pages > 1 && (
                <div className="flex items-center justify-between border-t border-zinc-100 px-4 py-3 text-sm sm:px-6 dark:border-zinc-800">
                  <span className="text-zinc-500">
                    {(f.page - 1) * PAGE_SIZE + 1}–{Math.min(f.page * PAGE_SIZE, total)} of {total}
                  </span>
                  <div className="flex gap-2">
                    {f.page > 1 && <Link className={buttonGhost} href={`/searches/${id}${filtersToQuery(f, { page: f.page - 1 })}`}>Previous</Link>}
                    {f.page < pages && <Link className={buttonGhost} href={`/searches/${id}${filtersToQuery(f, { page: f.page + 1 })}`}>Next</Link>}
                  </div>
                </div>
              )}
              </>
              )}
            </section>
            <p className="text-xs text-zinc-500">
              Scores are opportunity scores (0–100): higher means the business needs help more. Open a lead to see every check. <Link href="/" className={link}>New search</Link>
            </p>
          </>
        )}
      </main>
    </>
  );
}

/** Issues the Website column badge already states. */
const BADGE_CODES = new Set(["no_website", "social_only", "site_dns", "site_down", "site_timeout", "site_parked", "site_invalid"]);

/** Compact chip text for the table. */
function shortLabel(i: Issue): string {
  const map: Record<string, string> = {
    no_website: "No website", social_only: "Social page only", site_dns: "Domain dead", site_down: "Site down",
    site_timeout: "Not responding", site_parked: "Parked domain", site_invalid: "Bad URL", ssl_invalid: "SSL error",
    no_https: "No HTTPS", not_mobile: "Not mobile-friendly", slow_mobile: "Very slow", meh_mobile: "Slow on mobile",
    slow_server: "Slow server", old_copyright: "Outdated", legacy_html: "Old tech", old_jquery: "Old jQuery",
    free_subdomain: "Free subdomain", diy_builder: "DIY builder", thin_page: "Thin content", no_booking: "No online booking",
    no_cta: "No contact CTA", poor_a11y: "Poor accessibility", no_analytics: "No analytics", no_pixel: "No ad pixel",
    no_title: "No page title", weak_title: "Weak title", no_meta_desc: "No meta description", no_h1: "No H1",
    poor_seo: "Low SEO score", no_social: "No social links",
  };
  return map[i.code] ?? i.label;
}
