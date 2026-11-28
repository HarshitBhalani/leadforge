"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { canEmail } from "@/lib/email-rules";
import { mailConfig } from "@/lib/mail-config";
import { countryProfile } from "@/lib/countries";

const uuid = z.uuid();
/** Days after the first email when each follow-up goes out. */
const FOLLOWUP_DAYS = [3, 7];

const startSchema = z.object({
  id: uuid,
  to_email: z.email().max(200),
  lang: z.enum(["en", "ar", "de"]),
  s1_subject: z.string().trim().min(3).max(200),
  s1_body: z.string().trim().min(40).max(5000),
  s2_body: z.string().trim().max(3000),
  s3_body: z.string().trim().max(3000),
  published: z.string().optional(),
  ab_test_id: z.string().optional(),
});

export type StartState = { ok?: boolean; error?: string };

/** Enrol a lead in a 3-step email sequence. Nothing is sent here: the worker sends during the lead's business hours. */
export async function startSequence(_prev: StartState, formData: FormData): Promise<StartState> {
  const user = await requireUser();
  if (!mailConfig().smtp) return { error: "Email sending is not set up. Add SMTP settings to .env and restart." };
  const parsed = startSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: `${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}` };
  const v = parsed.data;

  const c = await pool.query<{ country_code: string | null }>("SELECT country_code FROM businesses WHERE id = $1", [v.id]);
  const country = countryProfile(c.rows[0]?.country_code);
  if (country.email === "caution" && v.published !== "1") {
    return { error: `${country.name}: confirm that the business published this address before emailing it.` };
  }
  const check = await canEmail(v.id, v.to_email, user.id);
  if (!check.ok) return { error: check.reason };

  // Optional subject-line A/B test: each sequence gets A or B at random.
  let abTestId: number | null = null;
  let variant: "A" | "B" | null = null;
  let subject1 = v.s1_subject;
  if (v.ab_test_id) {
    const t = await pool.query<{ id: number; subject_a: string; subject_b: string; name: string }>(
      "SELECT b.name, t.id, t.subject_a, t.subject_b FROM ab_tests t, businesses b WHERE t.id = $1 AND t.active AND b.id = $2",
      [Number(v.ab_test_id), v.id],
    );
    const test = t.rows[0];
    if (!test) return { error: "That A/B test is not active." };
    abTestId = test.id;
    variant = Math.random() < 0.5 ? "A" : "B";
    subject1 = (variant === "A" ? test.subject_a : test.subject_b).replaceAll("{name}", test.name).slice(0, 200);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const seq = await client.query<{ id: string }>(
      "INSERT INTO sequences (business_id, to_email, lang, created_by, ab_test_id, ab_variant) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
      [v.id, v.to_email.toLowerCase(), v.lang, user.id, abTestId, variant],
    );
    const sid = seq.rows[0].id;
    const steps = [
      { no: 1, delay: 0, subject: subject1, body: v.s1_body },
      { no: 2, delay: FOLLOWUP_DAYS[0], subject: "", body: v.s2_body },
      { no: 3, delay: FOLLOWUP_DAYS[1], subject: "", body: v.s3_body },
    ].filter((s) => s.body.length > 0);
    for (const s of steps) {
      await client.query(
        `INSERT INTO sequence_steps (sequence_id, step_no, delay_days, subject, body, due_at)
         VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6::int))`,
        [sid, s.no, s.delay, s.subject, s.body, s.delay],
      );
    }
    await client.query("INSERT INTO activities (business_id, user_id, kind, channel, body) VALUES ($1, $2, 'note', 'email', $3)", [
      v.id, user.id, `Email sequence started (${steps.length} emails) to ${v.to_email}`,
    ]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    if ((e as { code?: string }).code === "23505") return { error: "This lead already has a running sequence." };
    throw e;
  } finally {
    client.release();
  }
  await audit(user.id, "sequence.start", { id: v.id });
  revalidatePath(`/leads/${v.id}`);
  return { ok: true };
}

async function setSequenceStatus(formData: FormData, status: "paused" | "active" | "stopped") {
  const user = await requireUser();
  const sid = uuid.parse(formData.get("sequence_id"));
  const { rows } = await pool.query<{ business_id: string }>(
    `UPDATE sequences SET status = $2, stop_reason = CASE WHEN $2 = 'stopped' THEN 'Stopped by you' ELSE NULL END, updated_at = now()
     WHERE id = $1 AND status IN ('active', 'paused') RETURNING business_id`,
    [sid, status],
  );
  if (status === "stopped") await pool.query("UPDATE sequence_steps SET status = 'skipped' WHERE sequence_id = $1 AND status = 'pending'", [sid]);
  if (status === "active") {
    // Retry a step that failed to send, and push overdue steps to "now" so they go out in order.
    await pool.query("UPDATE sequence_steps SET status = 'pending', error = NULL WHERE sequence_id = $1 AND status = 'failed'", [sid]);
  }
  await audit(user.id, `sequence.${status}`, { sid });
  if (rows[0]) revalidatePath(`/leads/${rows[0].business_id}`);
}

export async function pauseSequence(formData: FormData) {
  await setSequenceStatus(formData, "paused");
}
export async function resumeSequence(formData: FormData) {
  await setSequenceStatus(formData, "active");
}
export async function stopSequenceAction(formData: FormData) {
  await setSequenceStatus(formData, "stopped");
}

export async function markReplyHandled(formData: FormData): Promise<void> {
  await requireUser();
  const id = z.coerce.number().int().positive().parse(formData.get("event_id"));
  const { rows } = await pool.query<{ business_id: string }>("UPDATE email_events SET handled = true WHERE id = $1 RETURNING business_id", [id]);
  revalidatePath("/inbox");
  if (rows[0]) revalidatePath(`/leads/${rows[0].business_id}`);
}
