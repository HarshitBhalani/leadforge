"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { enqueueAi, enqueueAudit, enqueueMockup, enqueueSpeedTests } from "@/lib/queue";

const uuid = z.uuid();

/** Re-run the website audit for one lead. */
export async function reauditLead(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const r = await pool.query(
    `INSERT INTO audits (business_id, status) SELECT id, 'pending' FROM businesses WHERE id = $1 AND website_status = 'has_site'
     ON CONFLICT (business_id) DO UPDATE SET status = 'pending' RETURNING business_id`,
    [id],
  );
  if (r.rowCount) await enqueueAudit([id]);
  await audit(user.id, "lead.reaudit", { id });
  revalidatePath(`/leads/${id}`);
}

/** Queue a Lighthouse speed test for one lead. */
export async function speedTestLead(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const r = await pool.query(
    `UPDATE audits SET lighthouse_status = 'queued', lighthouse_error = NULL
     WHERE business_id = $1 AND reachability = 'ok' AND lighthouse_status NOT IN ('queued', 'running') RETURNING business_id`,
    [id],
  );
  if (r.rowCount) await enqueueSpeedTests([id]);
  await audit(user.id, "lead.speedtest", { id });
  revalidatePath(`/leads/${id}`);
}

/** Queue speed tests for the next 20 best untested leads of a search. */
export async function speedTestMore(formData: FormData): Promise<void> {
  const user = await requireUser();
  const searchId = uuid.parse(formData.get("searchId"));
  const { rows } = await pool.query<{ id: string }>(
    `UPDATE audits SET lighthouse_status = 'queued', lighthouse_error = NULL
     WHERE business_id IN (
       SELECT b.id FROM businesses b JOIN audits a ON a.business_id = b.id
       WHERE b.search_id = $1 AND a.reachability = 'ok' AND a.lighthouse_status IN ('none', 'failed') AND NOT b.is_chain
       ORDER BY greatest(coalesce(b.website_score, 0), coalesce(b.marketing_score, 0)) DESC LIMIT 20)
     RETURNING business_id AS id`,
    [searchId],
  );
  await enqueueSpeedTests(rows.map((r) => r.id));
  await audit(user.id, "search.speedtest_more", { searchId, n: rows.length });
  revalidatePath(`/searches/${searchId}`);
}

/** Queue a concept homepage mockup (en or ar) for a lead. */
export async function generateMockup(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const lang = z.enum(["en", "ar", "de"]).catch("en").parse(formData.get("lang"));
  await pool.query(
    `INSERT INTO mockups (business_id, status, lang) VALUES ($1, 'queued', $2)
     ON CONFLICT (business_id) DO UPDATE SET status = 'queued', lang = $2, error = NULL, updated_at = now()`,
    [id, lang],
  );
  await enqueueMockup(id);
  await audit(user.id, "lead.mockup", { id, lang });
  revalidatePath(`/leads/${id}`);
}

/** Queue AI polishing of the outreach drafts (local Ollama model). */
export async function polishMessages(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const r = await pool.query(
    "UPDATE businesses SET ai_status = 'queued', ai_error = NULL WHERE id = $1 AND ai_status NOT IN ('queued', 'running') RETURNING id",
    [id],
  );
  if (r.rowCount) await enqueueAi(id);
  await audit(user.id, "lead.ai_polish", { id });
  revalidatePath(`/leads/${id}`);
}
