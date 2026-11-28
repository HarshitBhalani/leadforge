import Link from "next/link";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { CATEGORY_LABEL, CATEGORY_TONE, suggestedReply, type ReplyCategory } from "@/lib/reply-classify";
import { countryProfile } from "@/lib/countries";
import { Header } from "@/components/header";
import { CopyButton } from "@/components/copy-button";
import { Badge, EmptyState, buttonGhost, cardPad } from "@/components/ui";
import { markReplyHandled } from "../leads/email-actions";

type Row = {
  id: number; business_id: string; name: string; country_code: string | null; subject: string | null; snippet: string | null;
  category: ReplyCategory; from_addr: string | null; occurred_at: Date; handled: boolean; lang: string | null;
};

const FILTERS = ["open", "interested", "meeting", "other", "not_interested", "unsubscribe", "bounce", "ooo", "all"] as const;

export default async function InboxPage(props: PageProps<"/inbox">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const f = (FILTERS as readonly string[]).includes(String(sp.f)) ? (String(sp.f) as (typeof FILTERS)[number]) : "open";
  const where =
    f === "open" ? "AND NOT e.handled AND e.category IN ('interested', 'meeting', 'other')"
    : f === "all" ? ""
    : "AND e.category = $1";
  const { rows } = await pool.query<Row>(
    `SELECT e.id, e.business_id, b.name, b.country_code, e.subject, e.snippet, e.category, e.from_addr, e.occurred_at, e.handled, s.lang
     FROM email_events e JOIN businesses b ON b.id = e.business_id LEFT JOIN sequences s ON s.id = e.sequence_id
     WHERE e.direction = 'in' ${where} ORDER BY e.occurred_at DESC LIMIT 200`,
    f === "open" || f === "all" ? [] : [f],
  );
  const sender = (await pool.query<{ sender_name: string }>("SELECT sender_name FROM sender_settings WHERE user_id = $1", [user.id])).rows[0]?.sender_name ?? "";

  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
          <p className="text-sm text-zinc-500">Replies to your sequences, sorted by what they mean. Answers are never sent automatically.</p>
        </div>
        <nav className="flex flex-wrap gap-1.5">
          {FILTERS.map((k) => (
            <Link key={k} href={`/inbox?f=${k}`} className={`rounded-full border px-3 py-1 text-sm ${f === k ? "border-blue-600 bg-blue-600 text-white" : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"}`}>
              {k === "open" ? "Needs reply" : k === "all" ? "All" : CATEGORY_LABEL[k]}
            </Link>
          ))}
        </nav>
        {rows.length === 0 ? (
          <EmptyState title={f === "open" ? "Nothing waiting for a reply" : "No replies here"}>Replies are read from your mailbox every 3 minutes.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => {
              const lang = (r.lang as "en" | "ar" | "de" | null) ?? (countryProfile(r.country_code).langs[0] as "en" | "ar" | "de");
              const reply = !r.handled ? suggestedReply(r.category, lang, r.name, sender) : null;
              return (
                <li key={r.id} className={cardPad}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={CATEGORY_TONE[r.category]}>{CATEGORY_LABEL[r.category]}</Badge>
                    <Link href={`/leads/${r.business_id}`} className="font-semibold hover:text-blue-600">{r.name}</Link>
                    <span className="text-xs text-zinc-500">{r.from_addr}</span>
                    <span className="ms-auto text-xs text-zinc-500">{r.occurred_at.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>
                  </div>
                  <div className="mt-1 text-sm font-medium">{r.subject}</div>
                  {r.snippet && <p dir="auto" className="mt-1 line-clamp-5 whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">{r.snippet}</p>}
                  {reply && (
                    <div className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
                      <div className="mb-1 text-xs font-medium text-zinc-500">Suggested reply</div>
                      <p dir="auto" className="whitespace-pre-wrap">{reply}</p>
                    </div>
                  )}
                  {!r.handled && (
                    <div className="mt-3 flex gap-2">
                      {reply && <CopyButton text={reply} label="Copy reply" />}
                      <form action={markReplyHandled}>
                        <input type="hidden" name="event_id" value={r.id} />
                        <button className={`${buttonGhost} text-xs`}>Mark handled</button>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
