import Link from "next/link";
import { pool } from "@/lib/db";
import { AD_LABEL, INSIGHT_LABEL, adsInsight, type AdPlatform, type AdsInsight } from "@/lib/ads";
import { Badge, EmptyState, ScoreBar, buttonGhost } from "@/components/ui";
import { scanAdsSearch } from "../../leads/ads-actions";

type Row = {
  id: string; name: string; city: string | null; website_status: string; is_chain: boolean;
  website_score: number | null; marketing_score: number | null; ads_confirmed: string[]; social_last_post: string | null;
  status: string | null; pixels: string[] | null; socials: Record<string, string> | null; shop: string | null;
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "improve_ads", label: "Improve ads" },
  { key: "sell_online", label: "Sell online" },
  { key: "start_ads", label: "Start ads" },
  { key: "running", label: "Running ads" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const LABEL_TONE = { improve_ads: "green", sell_online: "blue", start_ads: "amber" } as const;
const PAGE = 50;
const ORDER: Record<string, number> = { improve_ads: 0, sell_online: 1, start_ads: 2 };

export async function AdsTab({ searchId, sp }: { searchId: string; sp: Record<string, string | string[] | undefined> }) {
  const filter: FilterKey = (FILTERS.map((x) => x.key) as string[]).includes(String(sp.ads)) ? (String(sp.ads) as FilterKey) : "all";
  const page = Math.max(1, Number.parseInt(String(sp.page ?? "1"), 10) || 1);
  const { rows } = await pool.query<Row>(
    `SELECT b.id, b.name, b.city, b.website_status, b.is_chain, b.website_score, b.marketing_score, b.ads_confirmed, b.social_last_post,
            s.status, s.pixels, s.socials, s.shop
     FROM businesses b LEFT JOIN ad_scans s ON s.business_id = b.id
     WHERE b.search_id = $1 AND NOT b.is_chain`,
    [searchId],
  );
  const scanned = rows.filter((r) => r.status === "done" || r.status === "failed").length;
  const waiting = rows.filter((r) => r.status === "pending" || r.status === "running").length;
  const unscanned = rows.filter((r) => !r.status).length;

  const items = rows
    .filter((r) => r.status === "done" || r.status === "failed")
    .map((r) => ({
      r,
      ins: adsInsight({
        pixels: (r.pixels ?? []) as AdPlatform[], confirmed: r.ads_confirmed, socials: Object.keys(r.socials ?? {}), shop: r.shop,
        hasSite: r.website_status === "has_site", lastPost: r.social_last_post, websiteScore: r.website_score,
        marketingScore: r.marketing_score, name: r.name,
      }) as AdsInsight,
    }))
    .filter(({ ins }) => (filter === "all" ? !!ins.label : filter === "running" ? ins.running.length > 0 : ins.label === filter))
    .sort((a, b) => (ORDER[a.ins.label ?? ""] ?? 9) - (ORDER[b.ins.label ?? ""] ?? 9) || b.ins.running.length - a.ins.running.length || a.r.name.localeCompare(b.r.name));
  const counts = (k: FilterKey) =>
    rows.filter((r) => r.status === "done" || r.status === "failed").map((r) => adsInsight({
      pixels: (r.pixels ?? []) as AdPlatform[], confirmed: r.ads_confirmed, socials: Object.keys(r.socials ?? {}), shop: r.shop,
      hasSite: r.website_status === "has_site", lastPost: r.social_last_post, websiteScore: r.website_score, marketingScore: r.marketing_score, name: r.name,
    })).filter((ins) => (k === "all" ? !!ins.label : k === "running" ? ins.running.length > 0 : ins.label === k)).length;
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  const shown = items.slice((page - 1) * PAGE, page * PAGE);
  const href = (o: { ads?: string; page?: number }) => {
    const p = new URLSearchParams({ tab: "ads" });
    const a = o.ads ?? filter;
    if (a !== "all") p.set("ads", a);
    if ((o.page ?? 1) > 1) p.set("page", String(o.page));
    return `/searches/${searchId}?${p}`;
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-4 py-4 sm:px-6 dark:border-zinc-800">
        <nav className="flex flex-wrap gap-1.5">
          {FILTERS.map((x) => (
            <Link key={x.key} href={href({ ads: x.key, page: 1 })} className={`rounded-full border px-3 py-1 text-sm ${filter === x.key ? "border-blue-600 bg-blue-600 text-white" : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"}`}>
              {x.label} <span className="opacity-70">({counts(x.key)})</span>
            </Link>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-3 text-xs text-zinc-500">
          <span className="w-32"><ScoreBar value={scanned} max={Math.max(1, rows.length)} tone={waiting ? "blue" : "green"} /></span>
          <span>{scanned}/{rows.length} checked{waiting ? ` · ${waiting} in queue` : ""}</span>
          {unscanned > 0 && waiting === 0 && (
            <form action={scanAdsSearch}>
              <input type="hidden" name="searchId" value={searchId} />
              <button className={`${buttonGhost} text-xs`}>Check {unscanned} businesses</button>
            </form>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="p-6">
          <EmptyState title={scanned === 0 ? "Not checked yet" : "Nobody in this group"}>
            {scanned === 0 ? "Click \"Check businesses\" above. Each website is opened once in a real browser to see its ad pixels, socials and shop." : "Try another filter."}
          </EmptyState>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/60">
              <tr>
                <th className="px-4 py-3 sm:pl-6">Business</th>
                <th className="px-4 py-3">Opportunity</th>
                <th className="px-4 py-3">Ads</th>
                <th className="px-4 py-3">Social</th>
                <th className="px-4 py-3 sm:pr-6">Online store</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {shown.map(({ r, ins }) => (
                <tr key={r.id} className="align-top hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40">
                  <td className="max-w-64 px-4 py-3 sm:pl-6">
                    <Link href={`/leads/${r.id}`} className="font-medium hover:text-blue-600">{r.name}</Link>
                    <div className="text-xs text-zinc-500">{r.city}</div>
                  </td>
                  <td className="max-w-80 px-4 py-3">
                    {ins.label ? <Badge tone={LABEL_TONE[ins.label]}>{INSIGHT_LABEL[ins.label]}</Badge> : <span className="text-xs text-zinc-400">–</span>}
                    {ins.pitch && <p className="mt-1 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">{ins.pitch}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex max-w-56 flex-wrap gap-1">
                      {ins.running.length === 0 ? <span className="text-xs text-zinc-400">none found</span> : ins.running.map((p) => (
                        <Badge key={p} tone={r.ads_confirmed.includes(p) ? "green" : "gray"} title={r.ads_confirmed.includes(p) ? "Confirmed in the ad library" : "Ad pixel on the website"}>
                          {AD_LABEL[p].split(" ")[0]}{r.ads_confirmed.includes(p) ? " ✓" : ""}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {Object.keys(r.socials ?? {}).length ? Object.keys(r.socials ?? {}).join(", ") : <span className="text-zinc-400">none</span>}
                    {r.social_last_post && <div className="text-zinc-500">last post {r.social_last_post}</div>}
                  </td>
                  <td className="px-4 py-3 text-xs sm:pr-6">{r.shop ?? <span className="text-zinc-400">no</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between border-t border-zinc-100 px-4 py-3 text-sm sm:px-6 dark:border-zinc-800">
          <span className="text-zinc-500">{(page - 1) * PAGE + 1}–{Math.min(page * PAGE, items.length)} of {items.length}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={buttonGhost} href={href({ page: page - 1 })}>Previous</Link>}
            {page < pages && <Link className={buttonGhost} href={href({ page: page + 1 })}>Next</Link>}
          </div>
        </div>
      )}
      <p className="border-t border-zinc-100 px-4 py-3 text-xs text-zinc-500 sm:px-6 dark:border-zinc-800">
        Grey = ad pixel found on their website (they track for ads). Green ✓ = you confirmed live ads in the ad library. Open a lead to check the ad libraries in one click.
      </p>
    </div>
  );
}
