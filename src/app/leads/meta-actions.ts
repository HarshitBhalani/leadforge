"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { recomputeMetaScore } from "@/lib/meta-db";

const text = (max: number) => z.string().trim().max(max);
const schema = z.object({
  id: z.uuid(),
  status: z.enum(["active", "none", ""]),
  ad_count: z.union([z.literal(""), z.coerce.number().int().min(0).max(10000)]),
  creative_notes: text(1000),
  fb_page: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(300)]),
  founder: text(120),
  notes: text(2000),
});

/** Save a manual Meta Ad Library check (Meta has no API for commercial ads, so a person checks). */
export async function saveMetaCheck(formData: FormData): Promise<void> {
  const user = await requireUser();
  const v = schema.parse(Object.fromEntries(
    ["id", "status", "ad_count", "creative_notes", "fb_page", "founder", "notes"].map((k) => [k, String(formData.get(k) ?? "").trim()]),
  ));
  const status = v.status || null;
  const adCount = status === "none" ? 0 : v.ad_count === "" ? null : v.ad_count;
  await pool.query(
    `UPDATE businesses SET meta_status = $2, meta_ad_count = $3, meta_creative_notes = $4, meta_fb_page = $5, meta_founder = $6,
       meta_notes = $7, meta_checked_at = now() WHERE id = $1`,
    [v.id, status, adCount, v.creative_notes || null, v.fb_page || null, v.founder || null, v.notes || null],
  );
  const label = status === "active" ? `active ads${adCount != null ? ` (${adCount})` : ""}` : status === "none" ? "no active ads found" : "not checked";
  await pool.query("INSERT INTO activities (business_id, user_id, kind, body) VALUES ($1, $2, 'note', $3)", [
    v.id, user.id, `Meta Ad Library: ${label}${v.founder ? ` · decision maker ${v.founder}` : ""}`,
  ]);
  await recomputeMetaScore(v.id);
  await audit(user.id, "meta.check", { id: v.id, status });
  revalidatePath(`/leads/${v.id}`);
}
