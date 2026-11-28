import { randomUUID } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { pool } from "../../src/lib/db";
import { mailConfig } from "../../src/lib/mail-config";
import { canEmail } from "../../src/lib/email-rules";
import { inSendWindow } from "../../src/lib/send-window";
import { DEFAULT_FOLLOWUP_DAYS } from "../../src/lib/crm";
import { getState, logActivity, setState, stopSequence } from "./state";

let transport: Transporter | null = null;
let transportKey = "";

function getTransport(): Transporter | null {
  const cfg = mailConfig();
  if (!cfg.smtp) return null;
  const key = `${cfg.smtp.host}:${cfg.smtp.port}:${cfg.smtp.user}`;
  if (!transport || key !== transportKey) {
    transport = nodemailer.createTransport({
      host: cfg.smtp.host,
      port: cfg.smtp.port,
      secure: cfg.smtp.secure,
      auth: { user: cfg.smtp.user, pass: cfg.smtp.pass },
      requireTLS: !cfg.smtp.secure && cfg.smtp.host !== "127.0.0.1" && cfg.smtp.host !== "localhost",
    });
    transportKey = key;
  }
  return transport;
}

type Due = {
  step_id: number; step_no: number; subject: string; body: string; sequence_id: string; business_id: string; to_email: string;
  created_by: string; country_code: string | null; seq_created: Date; total_steps: number; first_message_id: string | null;
  first_subject: string;
};

const OPT_OUT_HINT = /(no thanks|won'?t contact you again|لا شكراً|لن أتواصل|melde mich nicht wieder|unsubscribe)/i;

/** Send at most ONE due sequence email, respecting the daily limit, the gap between sends and local business hours. */
export async function sendTick(): Promise<void> {
  const cfg = mailConfig();
  const t = getTransport();
  if (!cfg.smtp || !t) return;

  const nextAfter = await getState("next_send_after");
  if (nextAfter && Date.now() < Number(nextAfter)) return;

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const sent = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM sequence_steps WHERE status = 'sent' AND sent_at >= $1", [midnight]);
  if (sent.rows[0].n >= cfg.dailyLimit) return;

  const { rows } = await pool.query<Due>(
    `SELECT st.id AS step_id, st.step_no, st.subject, st.body, s.id AS sequence_id, s.business_id, s.to_email, s.created_by,
            b.country_code, s.created_at AS seq_created,
            (SELECT count(*)::int FROM sequence_steps x WHERE x.sequence_id = s.id) AS total_steps,
            (SELECT message_id FROM sequence_steps x WHERE x.sequence_id = s.id AND x.step_no = 1) AS first_message_id,
            (SELECT subject FROM sequence_steps x WHERE x.sequence_id = s.id AND x.step_no = 1) AS first_subject
     FROM sequence_steps st JOIN sequences s ON s.id = st.sequence_id JOIN businesses b ON b.id = s.business_id
     WHERE st.status = 'pending' AND st.due_at <= now() AND s.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM sequence_steps p WHERE p.sequence_id = s.id AND p.step_no < st.step_no AND p.status IN ('pending', 'sending', 'failed'))
     ORDER BY st.due_at LIMIT 50`,
  );

  // Testing only: lets you send outside business hours (e.g. against a local test mail server).
  const ignoreHours = process.env.EMAIL_IGNORE_BUSINESS_HOURS === "true";
  for (const d of rows) {
    if (!ignoreHours && !inSendWindow(d.country_code)) continue;

    // Someone answered? Stop instead of sending a follow-up.
    const replied = await pool.query("SELECT 1 FROM email_events WHERE business_id = $1 AND direction = 'in' AND category <> 'ooo' AND occurred_at >= $2 LIMIT 1", [
      d.business_id, d.seq_created,
    ]);
    if (replied.rowCount) {
      await stopSequence(d.sequence_id, "They replied");
      continue;
    }
    const check = await canEmail(d.business_id, d.to_email, d.created_by);
    if (!check.ok) {
      await stopSequence(d.sequence_id, check.reason);
      await logActivity(d.business_id, null, "note", `Email sequence stopped: ${check.reason}`);
      continue;
    }

    const claim = await pool.query("UPDATE sequence_steps SET status = 'sending' WHERE id = $1 AND status = 'pending' RETURNING id", [d.step_id]);
    if (!claim.rowCount) continue;

    const sender = await pool.query<{ sender_name: string; agency_name: string; email: string }>("SELECT sender_name, agency_name, email FROM sender_settings WHERE user_id = $1", [d.created_by]);
    const s = sender.rows[0];
    const fromName = cfg.fromName || [s?.sender_name, s?.agency_name].filter(Boolean).join(" | ");
    const domain = cfg.fromAddr.split("@")[1] ?? "localhost";
    const messageId = `<${randomUUID()}@${domain}>`;
    let body = d.body;
    if (!OPT_OUT_HINT.test(body)) body += `\n\nIf this isn't relevant, just reply "no thanks" and I won't contact you again.`;
    const subject = d.step_no === 1 ? d.subject : d.subject || `Re: ${d.first_subject}`;

    try {
      await t.sendMail({
        from: fromName ? { name: fromName, address: cfg.fromAddr } : cfg.fromAddr,
        to: d.to_email,
        replyTo: s?.email || undefined,
        subject,
        text: body,
        messageId,
        ...(d.step_no > 1 && d.first_message_id ? { inReplyTo: d.first_message_id, references: [d.first_message_id] } : {}),
        headers: { "List-Unsubscribe": `<mailto:${s?.email || cfg.fromAddr}?subject=unsubscribe>` },
      });
      await pool.query("UPDATE sequence_steps SET status = 'sent', sent_at = now(), message_id = $2, error = NULL WHERE id = $1", [d.step_id, messageId]);
      await pool.query(
        `INSERT INTO email_events (business_id, sequence_id, direction, message_id, from_addr, to_addr, subject, snippet)
         VALUES ($1, $2, 'out', $3, $4, $5, $6, $7)`,
        [d.business_id, d.sequence_id, messageId, cfg.fromAddr, d.to_email, subject, body.slice(0, 800)],
      );
      await pool.query(
        `UPDATE businesses SET stage = CASE WHEN stage = 'new' THEN 'contacted' ELSE stage END,
           stage_changed_at = CASE WHEN stage = 'new' THEN now() ELSE stage_changed_at END,
           first_contacted_at = coalesce(first_contacted_at, now()),
           next_followup = CASE WHEN $2 THEN current_date + $3::int ELSE next_followup END,
           owner_id = coalesce(owner_id, $4)
         WHERE id = $1`,
        [d.business_id, d.step_no === d.total_steps, DEFAULT_FOLLOWUP_DAYS, d.created_by],
      );
      await logActivity(d.business_id, d.created_by, "contacted", `Sequence email ${d.step_no}/${d.total_steps} sent to ${d.to_email}: "${subject}"`);
      if (d.step_no === d.total_steps) {
        await pool.query("UPDATE sequences SET status = 'completed', updated_at = now() WHERE id = $1", [d.sequence_id]);
      }
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 400);
      await pool.query("UPDATE sequence_steps SET status = 'failed', error = $2 WHERE id = $1", [d.step_id, msg]);
      await pool.query("UPDATE sequences SET status = 'paused', stop_reason = $2, updated_at = now() WHERE id = $1", [d.sequence_id, `Send failed: ${msg}`]);
      await setState("last_send_error", `${new Date().toISOString()} ${msg}`);
    }
    // Space sends out like a human: the configured gap plus 0-90 s of jitter.
    await setState("next_send_after", String(Date.now() + cfg.minGapMinutes * 60_000 + Math.floor(Math.random() * 90_000)));
    return; // one email per tick
  }
}

/** Check SMTP login (used by the Settings page through the worker-free path too). */
export async function verifySmtp(): Promise<string | null> {
  const t = getTransport();
  if (!t) return "SMTP is not configured in .env";
  try {
    await t.verify();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
