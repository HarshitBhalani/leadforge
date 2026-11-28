// Email integration test against the LOCAL GreenMail server (docker compose --profile mailtest up -d greenmail).
// Phases in order: setup | send | followup | replies, each with three lead ids. See README "Testing email safely".
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { pool } from "../../src/lib/db";
import { canEmail } from "../../src/lib/email-rules";
import { dncMatches } from "../../src/lib/dnc";
import { sendTick } from "../../worker/email/send";
import { imapTick } from "../../worker/email/imap";

const [phase, L1, L2, L3] = process.argv.slice(2);
const results: string[] = [];
const check = (n: string, ok: boolean, x: unknown = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${n}${x !== "" ? `  (${typeof x === "string" ? x : JSON.stringify(x)})` : ""}`);
const smtp = nodemailer.createTransport({ host: "127.0.0.1", port: 3025, secure: false });

async function mailbox(user: string) {
  const c = new ImapFlow({ host: "127.0.0.1", port: 3143, secure: false, auth: { user, pass: "x" }, logger: false });
  await c.connect();
  const lock = await c.getMailboxLock("INBOX");
  const out = [];
  try {
    for await (const m of c.fetch("1:*", { source: true })) if (m.source) out.push(await simpleParser(m.source));
  } finally {
    lock.release();
    await c.logout();
  }
  return out;
}
async function tick() {
  await pool.query("DELETE FROM mailbox_state WHERE key = 'next_send_after'");
  await sendTick();
}
async function seqStep(lead: string, no: number) {
  const r = await pool.query<{ status: string; message_id: string | null; sid: string; seq_status: string }>(
    `SELECT st.status, st.message_id, s.id AS sid, s.status AS seq_status FROM sequences s JOIN sequence_steps st ON st.sequence_id = s.id
     WHERE s.business_id = $1 AND st.step_no = $2 ORDER BY s.created_at DESC LIMIT 1`,
    [lead, no],
  );
  return r.rows[0];
}

async function main() {
  if (phase === "setup") {
    let i = 1;
    for (const id of [L1, L2, L3]) {
      await pool.query("INSERT INTO contacts (business_id, kind, value, source, confidence, mx_ok, is_role) VALUES ($1, 'email', $2, 'listing:test', 0.8, true, false) ON CONFLICT DO NOTHING", [id, `owner${i}@biz.test`]);
      i++;
    }
    const u = await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = 'test@leadforge.local'`);
    await pool.query(
      "INSERT INTO sender_settings (user_id, sender_name, agency_name, email) VALUES ($1, 'Test Sender', 'Test Agency', 'reply@leadforge.test') ON CONFLICT (user_id) DO NOTHING",
      [u.rows[0].id],
    );
    // L2 and L3 sequences are created directly (L1 goes through the UI).
    for (const [id, n] of [[L2, 2], [L3, 3]] as const) {
      const s = await pool.query<{ id: string }>("INSERT INTO sequences (business_id, to_email, lang, created_by) VALUES ($1, $2, 'en', $3) RETURNING id", [id, `owner${n}@biz.test`, u.rows[0].id]);
      await pool.query("INSERT INTO sequence_steps (sequence_id, step_no, delay_days, subject, body, due_at) VALUES ($1, 1, 0, 'Website idea', 'Hello there, quick idea for your business website. Reply no thanks to opt out.', now())", [s.rows[0].id]);
    }
    console.log("setup done");
  }

  if (phase === "send") {
    for (let k = 0; k < 3; k++) await tick();
    const s1 = await seqStep(L1, 1);
    check("L1 step 1 sent", s1?.status === "sent", s1?.status);
    check("L2 + L3 step 1 sent", (await seqStep(L2, 1))?.status === "sent" && (await seqStep(L3, 1))?.status === "sent");
    const box = await mailbox("owner1@biz.test");
    const m = box.find((x) => x.messageId === s1?.message_id);
    check("email arrived at the lead's mailbox", !!m, box.length);
    check("List-Unsubscribe header present", !!(m?.headers.get("list-unsubscribe") || (m?.headers.get("list") as { unsubscribe?: unknown } | undefined)?.unsubscribe));
    check("plain text with opt-out line", !!m?.text && /no thanks|won't contact you again/i.test(m.text));
    check("reply-to = sender's email", (m?.replyTo?.value[0]?.address ?? "") === "reply@leadforge.test", m?.replyTo?.text);
    const st = await pool.query("SELECT stage FROM businesses WHERE id = $1", [L1]);
    check("lead moved to Contacted", st.rows[0].stage === "contacted", st.rows[0].stage);
  }

  if (phase === "followup") {
    await pool.query("UPDATE sequence_steps SET due_at = now() - interval '1 minute' WHERE step_no = 2 AND sequence_id = (SELECT id FROM sequences WHERE business_id = $1 ORDER BY created_at DESC LIMIT 1)", [L1]);
    await tick();
    const s1 = await seqStep(L1, 1);
    const s2 = await seqStep(L1, 2);
    check("L1 follow-up sent", s2?.status === "sent", s2?.status);
    const box = await mailbox("owner1@biz.test");
    const m = box.find((x) => x.messageId === s2?.message_id);
    check("follow-up is in the same thread (In-Reply-To)", m?.inReplyTo === s1?.message_id, m?.inReplyTo);
    check("follow-up subject starts with Re:", /^Re:/.test(m?.subject ?? ""), m?.subject);
  }

  if (phase === "replies") {
    const s2 = await seqStep(L1, 2);
    await smtp.sendMail({ from: "owner1@biz.test", to: "out@leadforge.test", subject: "Re: website", text: "Sounds good, how much would it cost?\n\nOn Mon you wrote:\n> quick idea", inReplyTo: s2?.message_id ?? undefined, references: s2?.message_id ? [s2.message_id] : undefined });
    await smtp.sendMail({ from: "owner2@biz.test", to: "out@leadforge.test", subject: "Re: Website idea", text: "Please remove me from your list." });
    await smtp.sendMail({ from: "Mail Delivery Subsystem <mailer-daemon@biz.test>", to: "out@leadforge.test", subject: "Delivery Status Notification (Failure)", text: "Your message to owner3@biz.test couldn't be delivered. Address not found." });
    await new Promise((r) => setTimeout(r, 1500));
    await imapTick();
    const ev = await pool.query<{ business_id: string; category: string }>("SELECT business_id, category FROM email_events WHERE direction = 'in'");
    const cat = (id: string) => ev.rows.find((e) => e.business_id === id)?.category;
    check("L1 reply classified interested", cat(L1) === "interested", cat(L1));
    check("L2 reply classified unsubscribe", cat(L2) === "unsubscribe", cat(L2));
    check("L3 bounce classified", cat(L3) === "bounce", cat(L3));
    const b = await pool.query<{ id: string; stage: string; next_followup: string | null }>("SELECT id, stage, next_followup FROM businesses WHERE id = ANY($1)", [[L1, L2, L3]]);
    const row = (id: string) => b.rows.find((r) => r.id === id)!;
    check("L1 stage Replied + follow-up today", row(L1).stage === "replied" && !!row(L1).next_followup, row(L1));
    const sq = await pool.query<{ business_id: string; status: string; stop_reason: string | null }>("SELECT business_id, status, stop_reason FROM sequences WHERE business_id = ANY($1)", [[L1, L2, L3]]);
    const s = (id: string) => sq.rows.find((r) => r.business_id === id);
    check("L1 sequence stopped (replied)", s(L1)?.status === "stopped" && s(L1)?.stop_reason === "They replied", s(L1));
    check("L2 on DNC + Lost", row(L2).stage === "lost" && !!(await pool.query("SELECT 1 FROM dnc WHERE value = 'owner2@biz.test'")).rowCount, row(L2).stage);
    const bounced = await pool.query("SELECT bounced FROM contacts WHERE business_id = $1 AND value = 'owner3@biz.test'", [L3]);
    check("L3 address marked bounced, sequence stopped", bounced.rows[0]?.bounced === true && s(L3)?.stop_reason === "Bounced", s(L3));
    const u = await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email = 'test@leadforge.local'`);
    const again = await canEmail(L2, "owner2@biz.test", u.rows[0].id);
    check("unsubscribed lead can't be emailed again", !again.ok, again.ok ? "" : again.reason);
    const again3 = await canEmail(L3, "owner3@biz.test", u.rows[0].id);
    check("bounced address can't be emailed again", !again3.ok, again3.ok ? "" : again3.reason);
    check("L2 unsubscribe does not block other leads on the same mail domain", (await dncMatches(L1)).length === 0);
    await imapTick();
    const n = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM email_events WHERE direction = 'in'");
    check("re-reading the inbox adds no duplicates", n.rows[0].n === 3, n.rows[0].n);
  }

  console.log(results.join("\n"));
}
main().finally(() => pool.end());
