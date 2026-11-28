/**
 * The one place that decides whether we may email a lead. Checked when a sequence is started
 * AND again right before every single email is sent.
 */
import { pool } from "./db";
import { countryProfile } from "./countries";
import { dncMatches } from "./dnc";

export type EmailCheck = { ok: true } | { ok: false; reason: string };

export async function canEmail(businessId: string, toEmail: string, senderUserId: string): Promise<EmailCheck> {
  const { rows } = await pool.query<{ country_code: string | null; stage: string; postal: string | null; bounced: boolean | null; mx_ok: boolean | null; source: string | null }>(
    `SELECT b.country_code, b.stage, s.postal_address AS postal, c.bounced, c.mx_ok, c.source
     FROM businesses b
     LEFT JOIN sender_settings s ON s.user_id = $3
     LEFT JOIN contacts c ON c.business_id = b.id AND c.kind = 'email' AND lower(c.value) = lower($2)
     WHERE b.id = $1`,
    [businessId, toEmail, senderUserId],
  );
  const r = rows[0];
  if (!r) return { ok: false, reason: "Lead not found." };
  const country = countryProfile(r.country_code);

  if (country.email === "no") return { ok: false, reason: `Cold email is not allowed in ${country.name}. Use LinkedIn or a contact form.` };
  if (!r.source) return { ok: false, reason: "This address is not one of the lead's known contacts." };
  if (r.source.startsWith("inferred")) return { ok: false, reason: "Only addresses the business published can be emailed." };
  if (r.bounced) return { ok: false, reason: "This address bounced before." };
  if (r.mx_ok === false) return { ok: false, reason: "The email domain doesn't accept mail." };
  if ((r.country_code === "US" || r.country_code === "CA") && !r.postal?.trim()) {
    return { ok: false, reason: "Add your postal address in Settings: US/Canada law requires it in cold emails." };
  }
  if (["won", "lost"].includes(r.stage)) return { ok: false, reason: `The lead is ${r.stage}.` };
  if ((await dncMatches(businessId)).length) return { ok: false, reason: "The lead is on the do-not-contact list." };
  return { ok: true };
}
