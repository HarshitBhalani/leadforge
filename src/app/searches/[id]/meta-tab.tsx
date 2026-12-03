import Link from "next/link";
import { pool } from "@/lib/db";
import { CATEGORY_LABEL, PRIORITY_LABEL, categoryOf, metaLibraryUrl, type MetaStatus, type Priority } from "@/lib/meta";
import { Badge, EmptyState, buttonGhost } from "@/components/ui";
import { scanAdsSearch } from "../../leads/ads-actions";
import { CATEGORY_TONE, PRIORITY_TONE } from "../../leads/[id]/meta-section";

type Row = {
  id: string; name: string; city: string | null; country_code: string | null; meta_score: number; meta_priority: Priority | null;
  meta_status: MetaStatus; meta_ad_count: number | null; shop: string | null; products: number | null; pixels: string[] | null;
  socials: Record<string, string> | null; meta_fb_page: string | null; has_email: boolean;
};

const FILTERS = [
  { key: "all", label: "All fits", where: "TRUE" },
  { key: "high", label: "High", where: "b.meta_priority = 'high'" },
  { key: "medium", label: "Medium", where: "b.meta_priority = 'medium'" },
  { key: "a", label: "Category A", where: "b.meta_status = 'active'" },
  { key: "b", label: "Category B", where: "b.meta_status = 'none'" },
  { key: "c", label: "Category C (needs check)", where: "b.meta_status IS NULL" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const PAGE = 25;
const SOCIAL_SHORT: Record<string, string> = { instagram: "IG", facebook: "FB", tiktok: "TT", youtube: "YT", pinterest: "Pin", linkedin: "in", twitter: "X", x: "X" };

export async function MetaTab({ searchId, sp }: { searchId: string; sp: Record<string, string | string[] | undefined> }) {
  const raw = String(Array.isArray(sp.meta) ? sp.meta[0] : sp.meta ?? "");
  const filter: FilterKey = FILTERS.find((x) => x.key === raw)?.key ?? "all";
  const where = FILTERS.find((x) => x.key === filter)!.where;
  const page = Math.max(1, Math.min(1000, Number.parseInt(String(sp.page ?? "1"), 10) || 1));

  const [statsQ, rowsQ] = await Promise.all([
    pool.query<Record<FilterKey, number> & { notfit: number; unscanned: number; waiting: number }>(
      `SELECT ${FILTERS.map((x) => `count(*) FILTER (WHERE b.meta_score IS NOT NULL AND ${x.where})::int AS "${x.key}"`).join(", ")},
              count(*) FILTER (WHERE b.meta_score IS NULL AND s.status IN ('done', 'failed'))::int AS notfit,
              count(*) FILTER (WHERE s.business_id IS NULL)::int AS unscanned,
              count(*) FILTER (WHERE s.status IN ('pending', 'running'))::int AS waiting
       FROM businesses b LEFT JOIN ad_scans s ON s.business_id = b.id WHERE b.search_id = $1`,
      [searchId],
    ),
    pool.query<Row>(
      `SELECT b.id, b.name, b.city, b.country_code, b.meta_score, b.meta_priority, b.meta_status, b.meta_ad_count, b.meta_fb_page,
              s.shop, s.products, s.pixels, s.socials,
              (b.email IS NOT NULL OR EXISTS (SELECT 1 FROM contacts c WHERE c.business_id = b.id AND c.kind = 'email' AND NOT c.bounced)) AS has_email
       FROM businesses b LEFT JOIN ad_scans s ON s.business_id = b.id
       WHERE b.search_id = $1 AND b.meta_score IS NOT NULL AND ${where}
       ORDER BY b.meta_score DESC, b.name LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`,
      [searchId],
    ),
  ]);
  const st = statsQ.rows[0];
  const total = st[filter];
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (o: { meta?: FilterKey; page?: number }) => {
    const p = new URLSearchParams({ tab: "meta" });
    const m = o.meta ?? filter;
    if (m !== "all") p.set("meta", m);
    if ((o.page ?? 1) > 1) p.set("page", String(o.page));
    return `/searches/${searchId}?${p}`;
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-4 py-4 sm:px-6 dark:border-zinc-800">
        <nav className="flex flex-wrap gap-1.5">
          {FILTERS.map((x) => (
            <Link key={x.key} href={href({ meta: x.key, page: 1 })} className={`rounded-full border px-3 py-1 text-sm ${filter === x.key ? "border-blue-600 bg-blue-600 text-white" : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"}`}>
              {x.label} <span className="opacity-70">({st[x.key]})</span>
            </Link>
          ))}
        </nav>
        <div className="ms-auto flex flex-wrap items-center gap-3 text-xs text-zinc-500">
          <span>{st.notfit} not a fit</span>
          {st.waiting > 0 && <span>{st.waiting} in queue</span>}
          {st.unscanned > 0 && <span>{st.unscanned} not scanned yet</span>}
          {st.unscanned > 0 && st.waiting === 0 && (
            <form action={scanAdsSearch}>
              <input type="hidden" name="searchId" value={searchId} />
              <button className={`${buttonGhost} text-xs`}>Scan now</button>
            </form>
          )}
          <a className={`${buttonGhost} text-xs`} href={`/api/searches/${searchId}/meta-export`}>Download sheet (24 columns)</a>
        </div>
      </div>

      {rowsQ.rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title={st.all === 0 ? "No scored brands yet" : "Nobody in this group"}>
            {st.all === 0 ? "Brands are scored after their website is scanned. Click \"Scan now\" above if some are not scanned yet." : "Try another filter."}
          </EmptyState>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/60">
              <tr>
                <th className="px-4 py-3 sm:pl-6">Brand</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Shop</th>
                <th className="px-4 py-3">Meta Pixel</th>
                <th className="px-4 py-3">Socials</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3 sm:pr-6">Ad Library</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {rowsQ.rows.map((r) => {
                const cat = categoryOf(r.meta_status);
                const socials = { ...(r.socials ?? {}), ...(r.meta_fb_page ? { facebook: r.meta_fb_page } : {}) };
                const pixel = (r.pixels ?? []).includes("meta");
                return (
                  <tr key={r.id} className="align-top hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40">
                    <td className="max-w-64 px-4 py-3 sm:pl-6">
                      <Link href={`/leads/${r.id}`} className="font-medium hover:text-blue-600">{r.name}</Link>
                      <div className="text-xs text-zinc-500">{r.city}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {r.meta_priority && <Badge tone={PRIORITY_TONE[r.meta_priority]}>{PRIORITY_LABEL[r.meta_priority]}</Badge>}
                      <span className="ms-2 tabular-nums text-xs text-zinc-500">{r.meta_score}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={CATEGORY_TONE[cat]} title={CATEGORY_LABEL[cat]}>{cat}</Badge>
                      {cat === "A" && r.meta_ad_count != null && <div className="mt-1 text-xs text-zinc-500">{r.meta_ad_count} ads</div>}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.shop ?? <span className="text-zinc-400">no</span>}
                      {r.products ? <div className="text-zinc-500">{r.products}+ products</div> : null}
                    </td>
                    <td className="px-4 py-3">{pixel ? <Badge tone="green">Yes</Badge> : <Badge>No</Badge>}</td>
                    <td className="px-4 py-3 text-xs">
                      {Object.keys(socials).length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(socials).map(([net, url]) => (
                            <a key={net} href={url} target="_blank" rel="noopener noreferrer nofollow" title={net} className="text-blue-600 hover:underline dark:text-blue-400">{SOCIAL_SHORT[net] ?? net}</a>
                          ))}
                        </div>
                      ) : <span className="text-zinc-400">none</span>}
                    </td>
                    <td className="px-4 py-3 text-xs">{r.has_email ? <span className="text-emerald-600 dark:text-emerald-400">✓</span> : <span className="text-zinc-400">–</span>}</td>
                    <td className="px-4 py-3 sm:pr-6">
                      <a href={metaLibraryUrl(r.name, r.country_code)} target="_blank" rel="noopener noreferrer" className={`${buttonGhost} whitespace-nowrap text-xs`}>Open ↗</a>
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
          <span className="text-zinc-500">{(page - 1) * PAGE + 1}–{Math.min(page * PAGE, total)} of {total}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={buttonGhost} href={href({ page: page - 1 })}>Previous</Link>}
            {page < pages && <Link className={buttonGhost} href={href({ page: page + 1 })}>Next</Link>}
          </div>
        </div>
      )}
      <p className="border-t border-zinc-100 px-4 py-3 text-xs text-zinc-500 sm:px-6 dark:border-zinc-800">
        A = active Meta ads, B = no active ads found, C = not checked yet. Open the Ad Library, then save the result on the lead page to move it to A or B.
      </p>
    </div>
  );
}
