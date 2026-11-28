"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { DEFAULT_FOLLOWUP_DAYS, isStage } from "@/lib/crm";
import { enqueueProposalPdf } from "@/lib/queue";
import type { Issue } from "@/lib/scoring";
import { issuePhrase } from "@/lib/outreach";

const uuid = z.uuid();

async function log(businessId: string, userId: string, kind: string, body: string | null, channel: string | null = null) {
  await pool.query("INSERT INTO activities (business_id, user_id, kind, channel, body) VALUES ($1, $2, $3, $4, $5)", [
    businessId, userId, kind, channel, body,
  ]);
}

/** Move a lead to a pipeline stage. */
export async function setStage(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const stage = formData.get("stage");
  if (!isStage(stage)) throw new Error("Invalid stage");
  const lostReason = z.string().trim().max(200).optional().parse(formData.get("lost_reason") || undefined);
  const r = await pool.query<{ old: string }>(
    `UPDATE businesses b SET stage = $2, stage_changed_at = now(),
       first_contacted_at = CASE WHEN $2 <> 'new' AND b.first_contacted_at IS NULL THEN now() ELSE b.first_contacted_at END,
       lost_reason = CASE WHEN $2 = 'lost' THEN $3 ELSE NULL END,
       next_followup = CASE WHEN $2 IN ('won', 'lost') THEN NULL ELSE b.next_followup END
     FROM businesses old WHERE b.id = $1 AND old.id = b.id RETURNING old.stage AS old`,
    [id, stage, lostReason ?? null],
  );
  if (r.rows[0] && r.rows[0].old !== stage) await log(id, user.id, "stage", `${r.rows[0].old} → ${stage}${lostReason ? ` (${lostReason})` : ""}`);
  revalidatePath(`/leads/${id}`);
  revalidatePath("/pipeline");
}

/**
 * Called when a message is opened in WhatsApp / email (or logged by hand): records the contact,
 * moves a new lead to "contacted" and sets a follow-up date if there is none.
 */
export async function markContacted(id: string, channel: string): Promise<void> {
  const user = await requireUser();
  uuid.parse(id);
  const ch = z.enum(["email", "whatsapp", "instagram", "call", "linkedin", "other"]).catch("other").parse(channel);
  await pool.query(
    `UPDATE businesses SET
       stage = CASE WHEN stage = 'new' THEN 'contacted' ELSE stage END,
       stage_changed_at = CASE WHEN stage = 'new' THEN now() ELSE stage_changed_at END,
       first_contacted_at = coalesce(first_contacted_at, now()),
       next_followup = coalesce(next_followup, current_date + $2::int),
       owner_id = coalesce(owner_id, $3)
     WHERE id = $1`,
    [id, DEFAULT_FOLLOWUP_DAYS, user.id],
  );
  await log(id, user.id, "contacted", null, ch);
  revalidatePath(`/leads/${id}`);
  revalidatePath("/pipeline");
}

export async function logContact(formData: FormData): Promise<void> {
  await markContacted(String(formData.get("id")), String(formData.get("channel") ?? "other"));
}

export async function addNote(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const body = z.string().trim().min(1).max(2000).parse(formData.get("body"));
  await log(id, user.id, "note", body);
  revalidatePath(`/leads/${id}`);
}

export async function setFollowup(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const raw = String(formData.get("date") ?? "");
  const date = raw ? z.iso.date().parse(raw) : null;
  await pool.query("UPDATE businesses SET next_followup = $2 WHERE id = $1", [id, date]);
  await log(id, user.id, "followup", date ? `Follow up on ${date}` : "Follow-up cleared");
  revalidatePath(`/leads/${id}`);
  revalidatePath("/pipeline");
}

export async function claimLead(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const mine = formData.get("release") !== "1";
  await pool.query("UPDATE businesses SET owner_id = $2 WHERE id = $1", [id, mine ? user.id : null]);
  revalidatePath(`/leads/${id}`);
  revalidatePath("/pipeline");
}

/** Put every contact of a lead (and its own website domain) on the do-not-contact list, and mark it lost. */
export async function addLeadToDnc(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const reason = z.string().trim().max(200).catch("Asked not to be contacted").parse(formData.get("reason") || "Asked not to be contacted");
  const { rows } = await pool.query<{ kind: string; value: string }>(
    "SELECT kind, value FROM contacts WHERE business_id = $1 AND kind IN ('email', 'phone', 'whatsapp')",
    [id],
  );
  const entries = new Map<string, { kind: string; value: string }>();
  for (const c of rows) {
    const kind = c.kind === "whatsapp" ? "phone" : c.kind;
    entries.set(`${kind}|${c.value.toLowerCase()}`, { kind, value: c.value.toLowerCase() });
  }
  const w = await pool.query<{ website: string | null }>("SELECT website FROM businesses WHERE id = $1", [id]);
  const host = w.rows[0]?.website?.replace(/^https?:\/\/(www\.)?/i, "").replace(/[/:?#].*$/, "").toLowerCase();
  if (host) entries.set(`domain|${host}`, { kind: "domain", value: host });

  for (const e of entries.values()) {
    await pool.query("INSERT INTO dnc (kind, value, reason, created_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [
      e.kind, e.value, reason, user.id,
    ]);
  }
  await pool.query("UPDATE businesses SET stage = 'lost', lost_reason = $2, stage_changed_at = now(), next_followup = NULL WHERE id = $1", [id, reason]);
  await log(id, user.id, "dnc", `Do not contact: ${reason} (${entries.size} entries)`);
  await audit(user.id, "dnc.add", { id, n: entries.size });
  revalidatePath(`/leads/${id}`);
}

export async function removeDnc(formData: FormData): Promise<void> {
  const user = await requireUser();
  const dncId = z.coerce.number().int().positive().parse(formData.get("dnc_id"));
  await pool.query("DELETE FROM dnc WHERE id = $1", [dncId]);
  await audit(user.id, "dnc.remove", { dncId });
  revalidatePath("/settings/dnc");
}

// ---- proposals ---------------------------------------------------------------------------------

export async function createProposal(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const packageId = z.coerce.number().int().positive().parse(formData.get("package_id"));
  const lang = z.enum(["en", "ar"]).catch("en").parse(formData.get("lang"));
  const discount = Math.round(z.coerce.number().min(0).max(1_000_000).catch(0).parse(formData.get("discount") || 0) * 100);

  const p = await pool.query<{ name: string; service: string; price_cents: number; currency: string; deliverables: string[]; timeline_days: number }>(
    "SELECT name, service, price_cents, currency, deliverables, timeline_days FROM packages WHERE id = $1 AND active",
    [packageId],
  );
  const pkg = p.rows[0];
  if (!pkg) throw new Error("Package not found");
  const a = await pool.query<{ issues: Issue[] | null; niche: string }>(
    "SELECT a.issues, s.niche FROM businesses b JOIN searches s ON s.id = b.search_id LEFT JOIN audits a ON a.business_id = b.id WHERE b.id = $1",
    [id],
  );
  const findings = (a.rows[0]?.issues ?? [])
    .filter((i) => i.points > 0 && (i.area === pkg.service || pkg.service === "website"))
    .slice(0, 6)
    .map((i) => (lang === "en" ? i.label : issuePhrase(i, lang, a.rows[0]?.niche ?? "")));

  await pool.query(
    `INSERT INTO proposals (business_id, package_id, title, lang, currency, price_cents, discount_cents, deliverables,
       timeline_days, findings, valid_until, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, current_date + 14, $11)`,
    [id, packageId, pkg.name, lang, pkg.currency, pkg.price_cents, Math.min(discount, pkg.price_cents), pkg.deliverables,
      pkg.timeline_days, findings, user.id],
  );
  const created = await pool.query<{ id: string }>("SELECT id FROM proposals WHERE business_id = $1 ORDER BY created_at DESC LIMIT 1", [id]);
  await enqueueProposalPdf(created.rows[0].id);
  await log(id, user.id, "proposal", `Proposal created: ${pkg.name}`);
  revalidatePath(`/leads/${id}`);
}

export async function setProposalStatus(formData: FormData): Promise<void> {
  const user = await requireUser();
  const pid = uuid.parse(formData.get("proposal_id"));
  const status = z.enum(["sent", "accepted", "declined"]).parse(formData.get("status"));
  const { rows } = await pool.query<{ business_id: string; price_cents: number; discount_cents: number; currency: string; service: string | null; status: string }>(
    `UPDATE proposals p SET status = $2,
       sent_at = CASE WHEN $2 = 'sent' THEN coalesce(p.sent_at, now()) ELSE p.sent_at END,
       decided_at = CASE WHEN $2 IN ('accepted', 'declined') THEN now() ELSE p.decided_at END
     FROM proposals old LEFT JOIN packages k ON k.id = old.package_id
     WHERE p.id = $1 AND old.id = p.id
     RETURNING p.business_id, p.price_cents, p.discount_cents, p.currency, k.service, old.status`,
    [pid, status],
  );
  const r = rows[0];
  if (!r) throw new Error("Proposal not found");
  const id = r.business_id;
  if (status === "sent") {
    await pool.query(
      "UPDATE businesses SET stage = 'proposal', stage_changed_at = now(), next_followup = coalesce(next_followup, current_date + 3) WHERE id = $1 AND stage NOT IN ('won', 'lost')",
      [id],
    );
    await log(id, user.id, "proposal", "Proposal sent");
  } else if (status === "accepted" && r.status !== "accepted") {
    await pool.query(
      "INSERT INTO deals (business_id, proposal_id, service, amount_cents, currency, created_by) VALUES ($1, $2, $3, $4, $5, $6)",
      [id, pid, r.service ?? "website", r.price_cents - r.discount_cents, r.currency, user.id],
    );
    await pool.query("UPDATE businesses SET stage = 'won', stage_changed_at = now(), next_followup = NULL WHERE id = $1", [id]);
    await log(id, user.id, "deal", `Won: ${(r.price_cents - r.discount_cents) / 100} ${r.currency}`);
  } else if (status === "declined") {
    await log(id, user.id, "proposal", "Proposal declined");
  }
  revalidatePath(`/leads/${id}`);
  revalidatePath("/pipeline");
}
