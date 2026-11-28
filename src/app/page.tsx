import Link from "next/link";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { NICHES, getNiche } from "@/lib/niches";
import { LEAD_THRESHOLD } from "@/lib/scoring";
import { Header } from "@/components/header";
import { AutoRefresh } from "@/components/auto-refresh";
import { EmptyState, ScoreBar, StatusBadge, card, cardPad } from "@/components/ui";
import { NewSearchForm } from "./new-search-form";

type Row = {
  id: string;
  niche: string;
  custom_keyword: string | null;
  location_query: string;
  country_code: string | null;
  status: string;
  progress: string | null;
  error: string | null;
  result_count: number;
  no_site_count: number;
  web_leads: number;
  mkt_leads: number;
  sites: number;
  audits_open: number;
  created_at: Date;
};

export default async function Home() {
  const user = await requireUser();
  const { rows } = await pool.query<Row>(
    `SELECT s.id, s.niche, s.custom_keyword, s.location_query, s.country_code, s.status, s.progress, s.error,
            s.result_count, s.no_site_count, s.created_at,
            coalesce(x.web_leads, 0) AS web_leads, coalesce(x.mkt_leads, 0) AS mkt_leads,
            coalesce(x.sites, 0) AS sites, coalesce(x.audits_open, 0) AS audits_open
     FROM searches s
     LEFT JOIN LATERAL (
       SELECT count(*) FILTER (WHERE b.website_score >= ${LEAD_THRESHOLD} AND NOT b.is_chain)::int AS web_leads,
              count(*) FILTER (WHERE b.marketing_score >= ${LEAD_THRESHOLD} AND NOT b.is_chain)::int AS mkt_leads,
              count(a.business_id)::int AS sites,
              count(*) FILTER (WHERE a.status IN ('pending', 'running'))::int AS audits_open
       FROM businesses b LEFT JOIN audits a ON a.business_id = b.id AND b.website_status = 'has_site'
       WHERE b.search_id = s.id
     ) x ON true
     ORDER BY s.created_at DESC LIMIT 100`,
  );
  const dueQ = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM businesses WHERE next_followup <= current_date AND stage NOT IN ('won', 'lost')",
  );
  const due = dueQ.rows[0].n;
  const active = rows.some((r) => r.status === "queued" || r.status === "running" || r.audits_open > 0);

  return (
    <>
      <Header email={user.email} />
      <AutoRefresh active={active} seconds={5} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {due > 0 && (
          <Link href="/pipeline" className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-900 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <span><b>{due} follow-up{due === 1 ? "" : "s"} due</b> today or overdue.</span>
            <span className="font-medium">Open pipeline →</span>
          </Link>
        )}
        <section className={`${cardPad} bg-gradient-to-br from-white to-blue-50/60 dark:from-zinc-900 dark:to-blue-950/30`}>
          <h1 className="text-xl font-semibold tracking-tight">Find businesses that need a website or marketing</h1>
          <p className="mb-5 mt-1 text-sm text-zinc-500">
            Pick a niche and a city. LeadForge finds the businesses (OpenStreetMap + Overture), checks every website and scores each lead.
          </p>
          <NewSearchForm niches={NICHES.map(({ key, label }) => ({ key, label }))} />
        </section>

        <section className={card}>
          <div className="flex items-center justify-between px-4 pb-2 pt-5 sm:px-6">
            <h2 className="text-base font-semibold">Searches</h2>
            <span className="text-xs text-zinc-500">{rows.length} total</span>
          </div>
          {rows.length === 0 ? (
            <div className="p-6">
              <EmptyState title="No searches yet">Start with something like Dentist in “Austin, Texas, USA”.</EmptyState>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/60">
                  <tr>
                    <th className="px-4 py-3 sm:pl-6">Search</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Found</th>
                    <th className="px-4 py-3 text-right">Website leads</th>
                    <th className="px-4 py-3 text-right">Marketing leads</th>
                    <th className="px-4 py-3 sm:pr-6">Started</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {rows.map((r) => {
                    const auditing = r.status === "done" && r.audits_open > 0;
                    return (
                      <tr key={r.id} className="align-top transition hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40">
                        <td className="px-4 py-3 sm:pl-6">
                          <Link className="font-medium text-zinc-900 hover:text-blue-600 dark:text-zinc-100 dark:hover:text-blue-400" href={`/searches/${r.id}`}>
                            {r.custom_keyword ?? getNiche(r.niche)?.label ?? r.niche}
                          </Link>
                          <div className="text-xs text-zinc-500">
                            {r.location_query}
                            {r.country_code ? ` · ${r.country_code}` : ""}
                          </div>
                        </td>
                        <td className="w-56 px-4 py-3">
                          {auditing ? (
                            <div>
                              <div className="mb-1 text-xs text-blue-600">Checking websites {r.sites - r.audits_open}/{r.sites}</div>
                              <ScoreBar value={r.sites - r.audits_open} max={Math.max(1, r.sites)} />
                            </div>
                          ) : (
                            <StatusBadge status={r.status} />
                          )}
                          {(r.status === "running" || r.status === "queued") && r.progress && (
                            <div className="mt-1 text-xs text-zinc-500">{r.progress}</div>
                          )}
                          {r.status === "failed" && r.error && <div className="mt-1 text-xs text-red-600">{r.error}</div>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{r.result_count}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-600 dark:text-red-400">{r.status === "done" ? r.web_leads : "–"}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-amber-600 dark:text-amber-400">{r.status === "done" ? r.mkt_leads : "–"}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-zinc-500 sm:pr-6">
                          {r.created_at.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
