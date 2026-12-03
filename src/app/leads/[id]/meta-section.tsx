import Link from "next/link";
import { pool } from "@/lib/db";
import { loadMetaFacts, loadMetaSender } from "@/lib/meta-db";
import { CATEGORY_LABEL, PRIORITY_LABEL, categoryOf, metaEmail, metaLibraryUrl, metaScore, observations, recommendedOffer } from "@/lib/meta";
import { CopyButton } from "@/components/copy-button";
import { Badge, EmptyState, ScoreBar, SectionTitle, button, buttonGhost, input, link, cardPad } from "@/components/ui";
import { saveMetaCheck } from "../meta-actions";

type Manual = {
  meta_status: string | null; meta_ad_count: number | null; meta_creative_notes: string | null; meta_fb_page: string | null;
  meta_founder: string | null; meta_notes: string | null; meta_checked_at: Date | null;
};

export const PRIORITY_TONE = { high: "green", medium: "amber", low: "gray" } as const;
export const CATEGORY_TONE = { A: "blue", B: "violet", C: "gray" } as const;

const label = "mb-1 block text-xs font-medium text-zinc-500";
const heading = "mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500";

export async function MetaSection({ leadId, userId }: { leadId: string; userId: string }) {
  const [facts, sender, m] = await Promise.all([
    loadMetaFacts(leadId),
    loadMetaSender(userId),
    pool.query<Manual>(
      "SELECT meta_status, meta_ad_count, meta_creative_notes, meta_fb_page, meta_founder, meta_notes, meta_checked_at FROM businesses WHERE id = $1",
      [leadId],
    ).then((r) => r.rows[0]),
  ]);
  if (!facts || !m) return null;
  const score = metaScore(facts);
  const cat = categoryOf(facts.status);
  const obs = observations(facts);
  const firstName = facts.founder?.trim().split(/\s+/)[0] || null;
  const email = metaEmail(facts, sender, firstName);
  const gmail = email && facts.email
    ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(facts.email)}&su=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.body)}`
    : null;

  return (
    <section className={cardPad}>
      <SectionTitle
        action={<a href={metaLibraryUrl(facts.name, facts.countryCode)} target="_blank" rel="noopener noreferrer" className={`${buttonGhost} text-xs`}>Meta Ad Library ↗</a>}
      >
        Meta Ads client
      </SectionTitle>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {score.fit ? (
          <>
            <Badge tone={PRIORITY_TONE[score.priority]}>{PRIORITY_LABEL[score.priority]} priority</Badge>
            <span className="text-sm font-semibold tabular-nums">{score.total}/100</span>
          </>
        ) : (
          <Badge tone="red">Not a fit: {score.reason}</Badge>
        )}
        <Badge tone={CATEGORY_TONE[cat]}>Category {cat}: {CATEGORY_LABEL[cat]}</Badge>
        <span className="text-xs text-zinc-500">Offer: {recommendedOffer(cat)}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          {score.fit && (
            <div>
              <div className={heading}>Score breakdown</div>
              <ul className="space-y-3">
                {score.parts.map((p) => (
                  <li key={p.key}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium">{p.label}</span>
                      <span className="tabular-nums text-zinc-500">{p.points} / {p.max}</span>
                    </div>
                    <ScoreBar value={p.points} max={p.max} tone={p.points >= p.max * 0.7 ? "green" : p.points >= p.max * 0.4 ? "amber" : "red"} />
                    {p.why.length > 0 && <p className="mt-1 text-xs text-zinc-500">{p.why.join(" · ")}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <div className={heading}>Verified facts</div>
              <ul className="list-disc space-y-1 ps-4 text-sm text-zinc-700 dark:text-zinc-300">
                {obs.website.map((o) => <li key={o}>{o}</li>)}
              </ul>
            </div>
            <div className="rounded-xl border border-dashed border-blue-200 p-3 dark:border-blue-900">
              <div className={heading}>Recommendations</div>
              <ul className="list-disc space-y-1 ps-4 text-sm text-zinc-700 dark:text-zinc-300">
                {obs.opportunities.map((o) => <li key={o}>{o}</li>)}
              </ul>
            </div>
          </div>
        </div>

        <form action={saveMetaCheck} className="space-y-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
          <input type="hidden" name="id" value={leadId} />
          <div className="text-xs font-medium text-zinc-500">Meta Ad Library check (by hand)</div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {([["active", "Active ads"], ["none", "No active ads found"], ["", "Not checked"]] as const).map(([v, l]) => (
              <label key={l} className="flex items-center gap-1.5 text-sm">
                <input type="radio" name="status" value={v} defaultChecked={(m.meta_status ?? "") === v} className="size-4 accent-blue-600" />
                {l}
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className={label}>Number of active ads</span>
              <input type="number" name="ad_count" min={0} max={10000} defaultValue={m.meta_ad_count ?? ""} className={input} />
            </label>
            <label className="block text-sm">
              <span className={label}>Founder / decision maker</span>
              <input name="founder" maxLength={120} defaultValue={m.meta_founder ?? ""} placeholder={facts.founder ?? ""} className={input} />
            </label>
          </div>
          <label className="block text-sm">
            <span className={label}>Confirmed Facebook Page URL</span>
            <input type="url" name="fb_page" maxLength={300} defaultValue={m.meta_fb_page ?? ""} placeholder="https://www.facebook.com/..." className={input} />
          </label>
          <label className="block text-sm">
            <span className={label}>Creative notes</span>
            <textarea name="creative_notes" rows={2} maxLength={1000} defaultValue={m.meta_creative_notes ?? ""} placeholder="Formats, hooks, offers seen in their ads" className={input} />
          </label>
          <label className="block text-sm">
            <span className={label}>Notes</span>
            <textarea name="notes" rows={2} maxLength={2000} defaultValue={m.meta_notes ?? ""} className={input} />
          </label>
          <div className="flex items-center gap-3">
            <button className={button}>Save check</button>
            {m.meta_checked_at && <span className="text-xs text-zinc-500">Checked {new Date(m.meta_checked_at).toLocaleDateString("en-GB")}</span>}
          </div>
        </form>
      </div>

      <div className="mt-6">
        <div className={heading}>Email ({recommendedOffer(cat)})</div>
        {!email ? (
          <EmptyState title="Check the Meta Ad Library first">
            Open the Ad Library above, then save whether they run active ads. The email is written for that answer.
          </EmptyState>
        ) : (
          <div className="space-y-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
            {!sender.name && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Your name is empty. Add it in <Link href="/settings" className={link}>Settings</Link> so the email is signed properly.
              </p>
            )}
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-medium">{email.subject}</p>
              <CopyButton text={email.subject} label="Copy subject" />
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm text-zinc-700 dark:text-zinc-300">{email.body}</pre>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton text={email.body} label="Copy body" />
              {gmail ? (
                <a href={gmail} target="_blank" rel="noopener noreferrer" className={`${buttonGhost} text-xs`}>Open in Gmail ↗</a>
              ) : (
                <span className="text-xs text-zinc-500">No email address found for this business.</span>
              )}
              <span className="text-xs text-zinc-400">Nothing is sent automatically. Read it, then send it yourself.</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
