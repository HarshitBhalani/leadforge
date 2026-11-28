import Link from "next/link";
import { pool } from "@/lib/db";
import { mailConfig } from "@/lib/mail-config";
import { countryProfile, type Lang } from "@/lib/countries";
import type { Drafts } from "@/lib/outreach";
import { CATEGORY_LABEL, CATEGORY_TONE, suggestedReply, type ReplyCategory } from "@/lib/reply-classify";
import { inSendWindow, localTime } from "@/lib/send-window";
import { SequenceStartForm } from "@/components/sequence-start-form";
import { CopyButton } from "@/components/copy-button";
import { Badge, EmptyState, SectionTitle, buttonGhost, cardPad, link } from "@/components/ui";
import { markReplyHandled, pauseSequence, resumeSequence, stopSequenceAction } from "../email-actions";

type Seq = { id: string; to_email: string; status: string; stop_reason: string | null; lang: string; created_at: Date };
type Step = { step_no: number; subject: string; status: string; due_at: Date; sent_at: Date | null; error: string | null };
type Ev = { id: number; direction: string; subject: string | null; snippet: string | null; category: ReplyCategory | null; from_addr: string | null; occurred_at: Date; handled: boolean };
type Contact = { value: string; source: string; mx_ok: boolean | null; bounced: boolean };

const when = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export async function EmailSection({
  leadId, leadName, countryCode, drafts, blocked, senderName,
}: {
  leadId: string; leadName: string; countryCode: string | null; drafts: Partial<Record<Lang, Drafts>>; blocked: boolean; senderName: string;
}) {
  const cfg = mailConfig();
  const country = countryProfile(countryCode);
  const [seqQ, evQ, cQ, abQ] = await Promise.all([
    pool.query<Seq>("SELECT id, to_email, status, stop_reason, lang, created_at FROM sequences WHERE business_id = $1 ORDER BY created_at DESC LIMIT 1", [leadId]),
    pool.query<Ev>("SELECT id, direction, subject, snippet, category, from_addr, occurred_at, handled FROM email_events WHERE business_id = $1 ORDER BY occurred_at DESC LIMIT 30", [leadId]),
    pool.query<Contact>("SELECT value, source, mx_ok, bounced FROM contacts WHERE business_id = $1 AND kind = 'email' ORDER BY confidence DESC", [leadId]),
    pool.query<{ id: number; name: string }>("SELECT id, name FROM ab_tests WHERE active ORDER BY created_at DESC"),
  ]);
  const seq = seqQ.rows[0] ?? null;
  const steps = seq
    ? (await pool.query<Step>("SELECT step_no, subject, status, due_at, sent_at, error FROM sequence_steps WHERE sequence_id = $1 ORDER BY step_no", [seq.id])).rows
    : [];
  const running = seq && (seq.status === "active" || seq.status === "paused");
  const emails = cQ.rows.filter((c) => !c.bounced && c.mx_ok !== false && !c.source.startsWith("inferred")).map((c) => c.value);
  const lang = (seq?.lang as Lang) ?? country.langs[0] ?? "en";

  let blockReason: string | null = null;
  if (!cfg.smtp) blockReason = "Email sending isn't set up yet (SMTP in .env).";
  else if (blocked) blockReason = "This lead is on the do-not-contact list.";
  else if (country.email === "no") blockReason = `Cold email isn't allowed in ${country.name}.`;
  else if (emails.length === 0) blockReason = "No usable email address for this lead.";

  return (
    <section className={cardPad}>
      <SectionTitle
        action={
          running && (
            <div className="flex gap-2">
              <form action={seq.status === "active" ? pauseSequence : resumeSequence}>
                <input type="hidden" name="sequence_id" value={seq.id} />
                <button className={buttonGhost}>{seq.status === "active" ? "Pause" : "Resume"}</button>
              </form>
              <form action={stopSequenceAction}>
                <input type="hidden" name="sequence_id" value={seq.id} />
                <button className={`${buttonGhost} text-red-600 dark:text-red-400`}>Stop</button>
              </form>
            </div>
          )
        }
      >
        Email sequence
      </SectionTitle>

      {seq && (
        <div className="mb-4">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={seq.status === "active" ? "green" : seq.status === "paused" ? "amber" : seq.status === "completed" ? "blue" : "gray"}>{seq.status}</Badge>
            <span className="text-zinc-600 dark:text-zinc-400">to {seq.to_email}</span>
            {seq.stop_reason && <span className="text-xs text-zinc-500">· {seq.stop_reason}</span>}
            {seq.status === "active" && (
              <span className="text-xs text-zinc-500">
                · their time {localTime(countryCode)} ({inSendWindow(countryCode) ? "business hours" : "outside business hours, waiting"})
              </span>
            )}
          </div>
          <ol className="space-y-1.5">
            {steps.map((s) => (
              <li key={s.step_no} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-16 text-xs font-medium text-zinc-500">Email {s.step_no}</span>
                <Badge tone={s.status === "sent" ? "green" : s.status === "failed" ? "red" : s.status === "skipped" ? "gray" : "blue"}>{s.status}</Badge>
                <span className="text-xs text-zinc-500">{s.sent_at ? `sent ${when(s.sent_at)}` : s.status === "pending" ? `due ${when(s.due_at)}` : ""}</span>
                {s.error && <span className="text-xs text-red-600">{s.error}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}

      {!running &&
        (blockReason ? (
          <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-400">
            {blockReason}{" "}
            {!cfg.smtp && <Link href="/settings/email" className={link}>How to set it up</Link>}
          </p>
        ) : (
          <SequenceStartForm
            leadId={leadId}
            emails={emails}
            drafts={Object.fromEntries(Object.entries(drafts).map(([l, dr]) => [l, { subject: dr!.email.subject, body: dr!.email.body, followup1: dr!.followup1, followup2: dr!.followup2 }]))}
            langs={country.langs.filter((l) => drafts[l])}
            needsPublishedConfirm={country.email === "caution"}
            countryName={country.name}
            abTests={abQ.rows}
          />
        ))}

      <h3 className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-zinc-500">Conversation</h3>
      {evQ.rows.length === 0 ? (
        <EmptyState title="No emails yet" />
      ) : (
        <ul className="space-y-3">
          {evQ.rows.map((e) => {
            const reply = e.direction === "in" && e.category ? suggestedReply(e.category, lang === "ar" || lang === "de" ? lang : "en", leadName, senderName) : null;
            return (
              <li key={e.id} className={`rounded-xl border p-3 text-sm ${e.direction === "in" ? "border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20" : "border-zinc-200 dark:border-zinc-800"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={e.direction === "in" ? "blue" : "gray"}>{e.direction === "in" ? "received" : "sent"}</Badge>
                  {e.category && <Badge tone={CATEGORY_TONE[e.category]}>{CATEGORY_LABEL[e.category]}</Badge>}
                  <span className="font-medium">{e.subject}</span>
                  <span className="ms-auto text-xs text-zinc-500">{when(e.occurred_at)}</span>
                </div>
                {e.snippet && <p dir="auto" className="mt-2 line-clamp-4 whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{e.snippet}</p>}
                {reply && !e.handled && (
                  <div className="mt-3 rounded-lg bg-white p-3 dark:bg-zinc-900">
                    <div className="mb-1 text-xs font-medium text-zinc-500">Suggested reply (edit and send from your mailbox)</div>
                    <p dir="auto" className="whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{reply}</p>
                    <div className="mt-2 flex gap-2">
                      <CopyButton text={reply} />
                      <form action={markReplyHandled}>
                        <input type="hidden" name="event_id" value={e.id} />
                        <button className={`${buttonGhost} text-xs`}>Mark handled</button>
                      </form>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
