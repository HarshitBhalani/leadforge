import { ImapFlow } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import { pool } from "../../src/lib/db";
import { mailConfig } from "../../src/lib/mail-config";
import { classifyReply, stripQuoted, type ReplyCategory } from "../../src/lib/reply-classify";
import { addEmailToDnc, getState, logActivity, setState, stopSequence } from "./state";

const firstAddr = (a: AddressObject | AddressObject[] | undefined): string => {
  const list = Array.isArray(a) ? a : a ? [a] : [];
  return list.flatMap((x) => x.value).find((v) => v.address)?.address?.toLowerCase() ?? "";
};

type Match = { business_id: string; sequence_id: string | null; to_email: string | null; created_by: string | null };

/** Which lead/sequence does an incoming message belong to? Thread headers first, then the sender address. */
async function matchMessage(ids: string[], from: string, bounceText: string | null): Promise<Match | null> {
  if (ids.length) {
    const r = await pool.query<Match>(
      `SELECT e.business_id, e.sequence_id, s.to_email, s.created_by FROM email_events e LEFT JOIN sequences s ON s.id = e.sequence_id
       WHERE e.direction = 'out' AND e.message_id = ANY($1) ORDER BY e.occurred_at DESC LIMIT 1`,
      [ids],
    );
    if (r.rows[0]) return r.rows[0];
  }
  if (bounceText) {
    // Bounces quote the failed recipient: look for any address we emailed.
    const addrs = [...new Set((bounceText.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []).map((a) => a.toLowerCase()))];
    if (addrs.length) {
      const r = await pool.query<Match>(
        "SELECT business_id, id AS sequence_id, to_email, created_by FROM sequences WHERE lower(to_email) = ANY($1) ORDER BY created_at DESC LIMIT 1",
        [addrs],
      );
      if (r.rows[0]) return r.rows[0];
    }
    return null;
  }
  if (from) {
    const r = await pool.query<Match>(
      "SELECT business_id, id AS sequence_id, to_email, created_by FROM sequences WHERE lower(to_email) = $1 ORDER BY created_at DESC LIMIT 1",
      [from],
    );
    if (r.rows[0]) return r.rows[0];
  }
  return null;
}

async function applyCategory(cat: ReplyCategory, m: Match, from: string) {
  const id = m.business_id;
  const label: Record<ReplyCategory, string> = {
    bounce: "Email bounced", ooo: "Out-of-office auto reply", unsubscribe: "Asked to unsubscribe", not_interested: "Replied: not interested",
    meeting: "Replied: wants a call", interested: "Replied: interested", other: "Replied",
  };
  await logActivity(id, null, "reply", `${label[cat]} (${from})`);
  if (cat === "ooo") return; // sequence continues

  if (m.sequence_id) await stopSequence(m.sequence_id, cat === "bounce" ? "Bounced" : "They replied");

  if (cat === "bounce") {
    // Record the bounce on the sequence even if all its emails had already gone out.
    if (m.sequence_id) await pool.query("UPDATE sequences SET status = 'stopped', stop_reason = 'Bounced', updated_at = now() WHERE id = $1", [m.sequence_id]);
    if (m.to_email) await pool.query("UPDATE contacts SET bounced = true, confidence = 0.05 WHERE business_id = $1 AND kind = 'email' AND lower(value) = lower($2)", [id, m.to_email]);
    return;
  }
  if (cat === "unsubscribe" || cat === "not_interested") {
    await addEmailToDnc(from || m.to_email || "", cat === "unsubscribe" ? "Unsubscribed by reply" : "Not interested (reply)", id);
    await pool.query(
      "UPDATE businesses SET stage = 'lost', lost_reason = $2, stage_changed_at = now(), next_followup = NULL WHERE id = $1 AND stage <> 'won'",
      [id, cat === "unsubscribe" ? "Unsubscribed" : "Not interested"],
    );
    return;
  }
  // interested / meeting / other: a human should answer today.
  await pool.query(
    `UPDATE businesses SET
       stage = CASE WHEN stage IN ('new', 'contacted') THEN (CASE WHEN $2 THEN 'meeting' ELSE 'replied' END)
                    WHEN stage = 'replied' AND $2 THEN 'meeting' ELSE stage END,
       stage_changed_at = now(), next_followup = current_date
     WHERE id = $1`,
    [id, cat === "meeting"],
  );
}

/** Read new messages in INBOX, match them to leads, classify and act. Safe to run every few minutes. */
export async function imapTick(): Promise<void> {
  const cfg = mailConfig();
  if (!cfg.imap) return;
  const client = new ImapFlow({
    host: cfg.imap.host,
    port: cfg.imap.port,
    secure: cfg.imap.secure,
    auth: { user: cfg.imap.user, pass: cfg.imap.pass },
    logger: false,
  });
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const box = client.mailbox;
      const validity = box ? String(box.uidValidity) : "0";
      let lastUid = Number(await getState("imap_last_uid")) || 0;
      if ((await getState("imap_uidvalidity")) !== validity) {
        // First run (or the mailbox was rebuilt): only look at the last 14 days.
        const since = new Date(Date.now() - 14 * 86_400_000);
        const uids = (await client.search({ since }, { uid: true })) || [];
        lastUid = uids.length ? Math.min(...uids) - 1 : box && typeof box.uidNext === "number" ? box.uidNext - 1 : 0;
        await setState("imap_uidvalidity", validity);
      }

      for await (const msg of client.fetch(`${lastUid + 1}:*`, { uid: true, source: true }, { uid: true })) {
        if (msg.uid <= lastUid || !msg.source) continue;
        const mail = await simpleParser(msg.source);
        const from = firstAddr(mail.from);
        const subject = mail.subject ?? "";
        const text = mail.text ?? "";
        const refs = [mail.inReplyTo, ...(Array.isArray(mail.references) ? mail.references : mail.references ? [mail.references] : [])]
          .filter((x): x is string => !!x);
        const autoSubmitted = /auto-(replied|generated)/i.test(String(mail.headers.get("auto-submitted") ?? ""));
        const cat = classifyReply({ from, subject, text, autoSubmitted });
        const m = await matchMessage(refs, cat === "bounce" ? "" : from, cat === "bounce" ? text : null);

        if (m) {
          const ins = await pool.query(
            `INSERT INTO email_events (business_id, sequence_id, direction, message_id, in_reply_to, from_addr, to_addr, subject, snippet, category, occurred_at, imap_uid)
             VALUES ($1, $2, 'in', $3, $4, $5, $6, $7, $8, $9, coalesce($10, now()), $11) ON CONFLICT DO NOTHING RETURNING id`,
            [m.business_id, m.sequence_id, mail.messageId ?? `uid-${validity}-${msg.uid}`, mail.inReplyTo ?? null, from, firstAddr(mail.to),
              subject.slice(0, 300), stripQuoted(text).slice(0, 800), cat, mail.date ?? null, msg.uid],
          );
          if (ins.rowCount) await applyCategory(cat, m, from);
        }
        lastUid = msg.uid;
        await setState("imap_last_uid", String(lastUid));
      }
      await setState("imap_last_ok", new Date().toISOString());
    } finally {
      lock.release();
    }
  } catch (e) {
    await setState("imap_last_error", `${new Date().toISOString()} ${e instanceof Error ? e.message : String(e)}`.slice(0, 400));
  } finally {
    await client.logout().catch(() => {});
  }
}
