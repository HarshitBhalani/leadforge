import { pool } from "@/lib/db";
import { AD_LABEL, AD_PLATFORMS, INSIGHT_LABEL, adLibraryLinks, adsInsight, type AdPlatform } from "@/lib/ads";
import { CopyButton } from "@/components/copy-button";
import { Badge, EmptyState, SectionTitle, button, buttonGhost, cardPad, input, link } from "@/components/ui";
import { saveAdsCheck, scanAdsLead } from "../ads-actions";

type Scan = { status: string; pixels: string[]; analytics: string[]; socials: Record<string, string>; shop: string | null; error: string | null; scanned_at: Date | null };

const ANALYTICS_LABEL: Record<string, string> = { ga4: "Google Analytics", gtm: "Google Tag Manager", clarity: "Microsoft Clarity", hotjar: "Hotjar" };
const TONE = { improve_ads: "green", sell_online: "blue", start_ads: "amber" } as const;

export async function AdsSection({
  lead,
}: {
  lead: {
    id: string; name: string; country_code: string | null; website_status: string; website: string | null; final_url: string | null;
    website_score: number | null; marketing_score: number | null; ads_confirmed: string[]; social_last_post: string | null; ads_checked_at: Date | null;
  };
}) {
  const s = (await pool.query<Scan>("SELECT status, pixels, analytics, socials, shop, error, scanned_at FROM ad_scans WHERE business_id = $1", [lead.id])).rows[0] ?? null;
  const busy = s?.status === "pending" || s?.status === "running";
  const domain = (() => {
    try {
      const u = lead.final_url ?? lead.website;
      return u ? new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "") : null;
    } catch {
      return null;
    }
  })();
  const ins = adsInsight({
    pixels: (s?.pixels ?? []) as AdPlatform[], confirmed: lead.ads_confirmed, socials: Object.keys(s?.socials ?? {}), shop: s?.shop ?? null,
    hasSite: lead.website_status === "has_site", lastPost: lead.social_last_post, websiteScore: lead.website_score,
    marketingScore: lead.marketing_score, name: lead.name,
  });

  return (
    <section className={cardPad}>
      <SectionTitle
        action={
          <form action={scanAdsLead}>
            <input type="hidden" name="id" value={lead.id} />
            <button className={buttonGhost} disabled={busy}>{busy ? "Checking..." : s ? "Check again" : "Check now"}</button>
          </form>
        }
      >
        Ads &amp; social
      </SectionTitle>

      {!s || busy ? (
        <EmptyState title={busy ? "Opening their website in a browser..." : "Not checked yet"}>
          {busy ? "Takes about 10-20 seconds. This page refreshes automatically." : "Click Check now: we look for ad pixels, social profiles and an online shop."}
        </EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Opportunity</div>
              {ins.label ? (
                <>
                  <Badge tone={TONE[ins.label]}>{INSIGHT_LABEL[ins.label]}</Badge>
                  <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">{ins.pitch}</p>
                  <div className="mt-2"><CopyButton text={ins.pitch ?? ""} label="Copy pitch" /></div>
                </>
              ) : (
                <p className="text-sm text-zinc-500">No clear ads/social angle. Use the website or marketing pitch instead.</p>
              )}
            </div>
            <div>
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Ad pixels on their website</div>
              {s.pixels.length ? (
                <div className="flex flex-wrap gap-1.5">{s.pixels.map((p) => <Badge key={p} tone="green">{AD_LABEL[p as AdPlatform] ?? p}</Badge>)}</div>
              ) : (
                <p className="text-sm text-zinc-500">{lead.website_status === "has_site" ? "None found." : "No website to check."}</p>
              )}
              {s.analytics.length > 0 && <p className="mt-1 text-xs text-zinc-500">Analytics: {s.analytics.map((a) => ANALYTICS_LABEL[a] ?? a).join(", ")}</p>}
              <p className="mt-1 text-xs text-zinc-500">A pixel means they track for ads. Confirm live ads in the ad libraries below.</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Social profiles</div>
                {Object.keys(s.socials).length ? (
                  <ul className="space-y-0.5 text-sm">
                    {Object.entries(s.socials).map(([net, url]) => (
                      <li key={net}><a className={link} href={url} target="_blank" rel="noopener noreferrer nofollow">{net} ↗</a></li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-zinc-500">None found.</p>}
              </div>
              <div>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Online store</div>
                <p className="text-sm">{s.shop ?? <span className="text-zinc-500">No</span>}</p>
              </div>
            </div>
            {s.error && <p className="text-xs text-amber-700 dark:text-amber-400">Website check problem: {s.error}</p>}
          </div>

          <div className="space-y-4">
            <div>
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Check by hand (1 click each)</div>
              <div className="flex flex-wrap gap-2">
                {adLibraryLinks(lead.name, lead.country_code, domain).map((l) => (
                  <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer" className={`${buttonGhost} text-xs`}>{l.label} ↗</a>
                ))}
              </div>
            </div>
            <form action={saveAdsCheck} className="space-y-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <input type="hidden" name="id" value={lead.id} />
              <div className="text-xs font-medium text-zinc-500">Live ads seen in the ad libraries</div>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {AD_PLATFORMS.map((p) => (
                  <label key={p} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" name="confirmed" value={p} defaultChecked={lead.ads_confirmed.includes(p)} className="size-4 accent-blue-600" />
                    {AD_LABEL[p].split(" ")[0]}
                  </label>
                ))}
              </div>
              <label className="block text-sm">
                <span className="mb-1 block text-xs font-medium text-zinc-500">Newest social post (date)</span>
                <input type="date" name="last_post" defaultValue={lead.social_last_post ?? ""} className={`${input} max-w-48`} />
              </label>
              <div className="flex items-center gap-3">
                <button className={button}>Save check</button>
                {lead.ads_checked_at && <span className="text-xs text-zinc-500">Checked {new Date(lead.ads_checked_at).toLocaleDateString("en-GB")}</span>}
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
