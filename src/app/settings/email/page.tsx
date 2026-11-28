import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { mailConfig, maskEmail } from "@/lib/mail-config";
import { Header } from "@/components/header";
import { Badge, SectionTitle, StatCard, cardPad } from "@/components/ui";
import { SettingsNav } from "../settings-nav";
import { TestMailbox } from "./test-mailbox";

export default async function EmailSettingsPage() {
  const user = await requireUser();
  const cfg = mailConfig();
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const [sentQ, stateQ, activeQ] = await Promise.all([
    pool.query<{ n: number }>("SELECT count(*)::int AS n FROM sequence_steps WHERE status = 'sent' AND sent_at >= $1", [midnight]),
    pool.query<{ key: string; value: string }>("SELECT key, value FROM mailbox_state"),
    pool.query<{ n: number }>("SELECT count(*)::int AS n FROM sequences WHERE status = 'active'"),
  ]);
  const st = Object.fromEntries(stateQ.rows.map((r) => [r.key, r.value]));

  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <SettingsNav active="email" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Sending" value={cfg.smtp ? <Badge tone="green">on</Badge> : <Badge>off</Badge>} hint={cfg.smtp ? maskEmail(cfg.fromAddr) : "SMTP not set"} />
          <StatCard label="Reply reading" value={cfg.imap ? <Badge tone="green">on</Badge> : <Badge>off</Badge>} hint={st.imap_last_ok ? `last check ${new Date(st.imap_last_ok).toLocaleTimeString("en-GB")}` : "not checked yet"} />
          <StatCard label="Sent today" value={`${sentQ.rows[0].n} / ${cfg.dailyLimit}`} hint={`${cfg.minGapMinutes}+ min between emails`} />
          <StatCard label="Active sequences" value={activeQ.rows[0].n} />
        </div>

        {(st.last_send_error || st.imap_last_error) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {st.last_send_error && <div>Last send error: {st.last_send_error}</div>}
            {st.imap_last_error && <div>Last inbox error: {st.imap_last_error}</div>}
          </div>
        )}

        <section className={cardPad}>
          <SectionTitle action={<TestMailbox />}>Mailbox</SectionTitle>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Credentials live only in <code>.env</code> (never in the database). After changing them, restart the worker and the app.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-50 p-3 text-xs dark:bg-zinc-800/60">{`SMTP_HOST=smtp.zoho.com        # or smtp.gmail.com, smtp.office365.com ...
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=outreach@yourbrand.com
SMTP_PASS=<app password>
MAIL_FROM_NAME=Your Name | Your Agency
IMAP_HOST=imap.zoho.com        # same mailbox, for reading replies
IMAP_PORT=993
EMAIL_DAILY_LIMIT=20           # start with 15-20 per day, raise slowly
EMAIL_MIN_GAP_MINUTES=4`}</pre>
          <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-zinc-600 dark:text-zinc-400">
            <li>Use a separate mailbox for outreach, never your personal one, and turn on SPF/DKIM for its domain.</li>
            <li>Emails are plain text, one at a time, only during the lead&apos;s local business hours, never on their weekend.</li>
            <li>Follow-ups go in the same thread. A reply, bounce or unsubscribe stops the sequence at once.</li>
            <li>&quot;Unsubscribe&quot; and &quot;not interested&quot; replies go straight onto the do-not-contact list.</li>
          </ul>
        </section>
      </main>
    </>
  );
}
