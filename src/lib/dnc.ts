import { pool } from "./db";

/** Do-not-contact entries that match any of a lead's contacts or its website domain. */
export async function dncMatches(businessId: string): Promise<{ kind: string; value: string; reason: string | null }[]> {
  const { rows } = await pool.query<{ kind: string; value: string; reason: string | null }>(
    `WITH c AS (
       SELECT CASE WHEN kind = 'whatsapp' THEN 'phone' ELSE kind END AS kind, lower(value) AS value
       FROM contacts WHERE business_id = $1 AND kind IN ('email', 'phone', 'whatsapp')
       UNION
       SELECT 'domain', lower(split_part(value, '@', 2)) FROM contacts WHERE business_id = $1 AND kind = 'email'
       UNION
       SELECT 'domain', lower(regexp_replace(regexp_replace(coalesce(b.website, ''), '^https?://(www\\.)?', ''), '[/:?#].*$', ''))
       FROM businesses b WHERE b.id = $1 AND b.website IS NOT NULL
     )
     SELECT d.kind, d.value, d.reason FROM dnc d JOIN c ON c.kind = d.kind AND c.value = lower(d.value)`,
    [businessId],
  );
  return rows;
}
