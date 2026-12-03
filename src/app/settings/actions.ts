"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { pool, audit } from "@/lib/db";
import { requireUser } from "@/lib/session";

const url = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(200)]);
const schema = z.object({
  sender_name: z.string().trim().max(80),
  agency_name: z.string().trim().max(80),
  email: z.union([z.literal(""), z.email().max(120)]),
  phone: z.string().trim().max(40),
  website: url,
  postal_address: z.string().trim().max(200),
  portfolio_url: url,
  sender_title: z.string().trim().max(80),
  meta_proof: z.string().trim().max(500),
});

export type SettingsState = { ok?: boolean; error?: string };

export async function saveSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(["sender_name", "agency_name", "email", "phone", "website", "postal_address", "portfolio_url", "sender_title", "meta_proof"].map((k) => [k, String(formData.get(k) ?? "").trim()])));
  if (!parsed.success) return { error: `${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}` };
  const v = parsed.data;
  await pool.query(
    `INSERT INTO sender_settings (user_id, sender_name, agency_name, email, phone, website, postal_address, portfolio_url, sender_title, meta_proof, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
     ON CONFLICT (user_id) DO UPDATE SET sender_name = $2, agency_name = $3, email = $4, phone = $5, website = $6,
       postal_address = $7, portfolio_url = $8, sender_title = $9, meta_proof = $10, updated_at = now()`,
    [user.id, v.sender_name, v.agency_name, v.email, v.phone, v.website, v.postal_address, v.portfolio_url, v.sender_title, v.meta_proof],
  );
  await audit(user.id, "settings.save");
  revalidatePath("/", "layout");
  return { ok: true };
}
