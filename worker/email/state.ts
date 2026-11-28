import { pool } from "../../src/lib/db";

export async function getState(key: string): Promise<string | null> {
  const { rows } = await pool.query<{ value: string }>("SELECT value FROM mailbox_state WHERE key = $1", [key]);
  return rows[0]?.value ?? null;
}

export async function setState(key: string, value: string): Promise<void> {
  await pool.query(
    `INSERT INTO mailbox_state (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [key, value],
  );
}

export async function logActivity(businessId: string, userId: string | null, kind: string, body: string | null, channel: string | null = "email") {
  await pool.query("INSERT INTO activities (business_id, user_id, kind, channel, body) VALUES ($1, $2, $3, $4, $5)", [
    businessId, userId, kind, channel, body,
  ]);
}

export async function stopSequence(sequenceId: string, reason: string) {
  await pool.query("UPDATE sequences SET status = 'stopped', stop_reason = $2, updated_at = now() WHERE id = $1 AND status IN ('active', 'paused')", [
    sequenceId, reason,
  ]);
  await pool.query("UPDATE sequence_steps SET status = 'skipped' WHERE sequence_id = $1 AND status = 'pending'", [sequenceId]);
}

/**
 * Never email this address again. Its domain is blocked too ONLY when it is the business's own website domain:
 * many small businesses share ISP or provider mail domains (comcast.net, rogers.com, q8.net...).
 */
export async function addEmailToDnc(email: string, reason: string, businessId: string | null = null) {
  const e = email.toLowerCase();
  await pool.query("INSERT INTO dnc (kind, value, reason, created_by) VALUES ('email', $1, $2, 'system') ON CONFLICT DO NOTHING", [e, reason]);
  const domain = e.split("@")[1];
  if (!domain || !businessId) return;
  const w = await pool.query<{ website: string | null }>("SELECT website FROM businesses WHERE id = $1", [businessId]);
  const host = w.rows[0]?.website?.replace(/^https?:\/\/(www\.)?/i, "").replace(/[/:?#].*$/, "").toLowerCase();
  if (host && host === domain) {
    await pool.query("INSERT INTO dnc (kind, value, reason, created_by) VALUES ('domain', $1, $2, 'system') ON CONFLICT DO NOTHING", [domain, reason]);
  }
}
