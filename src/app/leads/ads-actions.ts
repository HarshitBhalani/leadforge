"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { enqueueAdsScan } from "@/lib/queue";
import { AD_PLATFORMS } from "@/lib/ads";

const uuid = z.uuid();

/** Save what was confirmed by hand: ads seen in the public ad libraries, and the newest social post date. */
export async function saveAdsCheck(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  const platforms = formData.getAll("confirmed").map(String).filter((p) => (AD_PLATFORMS as readonly string[]).includes(p));
  const raw = String(formData.get("last_post") ?? "");
  const lastPost = raw ? z.iso.date().parse(raw) : null;
  await pool.query("UPDATE businesses SET ads_confirmed = $2, social_last_post = $3, ads_checked_at = now() WHERE id = $1", [id, platforms, lastPost]);
  await pool.query("INSERT INTO activities (business_id, user_id, kind, body) VALUES ($1, $2, 'note', $3)", [
    id, user.id, `Ads check: ${platforms.length ? platforms.join(", ") : "no ads found"}${lastPost ? ` · last post ${lastPost}` : ""}`,
  ]);
  await audit(user.id, "ads.check", { id, platforms });
  revalidatePath(`/leads/${id}`);
}

export async function scanAdsLead(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = uuid.parse(formData.get("id"));
  await pool.query(
    `INSERT INTO ad_scans (business_id, status) VALUES ($1, 'pending') ON CONFLICT (business_id) DO UPDATE SET status = 'pending'`,
    [id],
  );
  await enqueueAdsScan([id]);
  await audit(user.id, "ads.scan", { id });
  revalidatePath(`/leads/${id}`);
}

/** Scan every business of a search that hasn't been scanned yet (e.g. searches made before this feature). */
export async function scanAdsSearch(formData: FormData): Promise<void> {
  const user = await requireUser();
  const searchId = uuid.parse(formData.get("searchId"));
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO ad_scans (business_id, status)
     SELECT b.id, 'pending' FROM businesses b LEFT JOIN ad_scans s ON s.business_id = b.id
     WHERE b.search_id = $1 AND (s.business_id IS NULL OR s.status = 'failed')
     ON CONFLICT (business_id) DO UPDATE SET status = 'pending' RETURNING business_id AS id`,
    [searchId],
  );
  await enqueueAdsScan(rows.map((r) => r.id));
  await audit(user.id, "ads.scan_search", { searchId, n: rows.length });
  revalidatePath(`/searches/${searchId}`);
}
