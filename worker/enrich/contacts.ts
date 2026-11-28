import { promises as dns } from "node:dns";
import { pool } from "../../src/lib/db";
import { likelyWhatsApp, toE164 } from "../../src/lib/phone";
import { fetchPage } from "../audit/net";
import { parsePage, type PageFacts } from "../audit/html";
import { hostOf, isSocialHost } from "../merge";

export type SiteContact = { kind: "email" | "phone" | "whatsapp" | "social"; value: string; path: string };

/** Link text / path that usually leads to contact details (EN, AR, DE, FR, ES). */
const CONTACT_RE = /contact|about|team|location|find-us|reach|kontakt|impressum|ueber-uns|über|nous-joindre|contacto|اتصل|تواصل|من-نحن|من نحن|اتصل بنا/i;

function collect(facts: PageFacts, path: string, out: SiteContact[]) {
  for (const v of facts.emails) out.push({ kind: "email", value: v, path });
  for (const v of facts.phones) out.push({ kind: "phone", value: v, path });
  for (const v of facts.whatsapp) out.push({ kind: "whatsapp", value: v, path });
  for (const v of facts.socials) out.push({ kind: "social", value: v, path });
}

/**
 * Contacts from the home page plus up to 3 contact/about pages on the same site.
 * Uses the same safe fetcher as the audit (private addresses blocked, size/time capped).
 */
export async function crawlContacts(finalUrl: string, home: PageFacts): Promise<{ contacts: SiteContact[]; pages: string[] }> {
  const base = new URL(finalUrl);
  const contacts: SiteContact[] = [];
  collect(home, base.pathname || "/", contacts);

  const seen = new Set<string>([base.pathname]);
  const candidates: string[] = [];
  for (const l of home.links) {
    let u: URL;
    try {
      u = new URL(l.href, base);
    } catch {
      continue;
    }
    if (u.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
    if (!/^https?:$/.test(u.protocol) || /\.(pdf|jpe?g|png|gif|zip|docx?)$/i.test(u.pathname)) continue;
    if (!CONTACT_RE.test(decodeURIComponent(u.pathname)) && !CONTACT_RE.test(l.text)) continue;
    if (seen.has(u.pathname)) continue;
    seen.add(u.pathname);
    u.hash = "";
    candidates.push(u.toString());
  }
  // Contact pages first, then about pages.
  candidates.sort((a, b) => Number(/contact|kontakt|اتصل|تواصل/i.test(b)) - Number(/contact|kontakt|اتصل|تواصل/i.test(a)));

  const pages: string[] = [];
  for (const url of candidates.slice(0, 3)) {
    try {
      const p = await fetchPage(url, 12_000);
      if (p.status >= 400 || !p.html) continue;
      const path = new URL(p.finalUrl).pathname;
      collect(parsePage(p.html), path, contacts);
      pages.push(path);
    } catch {
      /* a missing contact page is not an error */
    }
  }
  return { contacts, pages };
}

// ---- email checks ------------------------------------------------------------------------------
const DISPOSABLE = new Set(["mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "yopmail.com", "trashmail.com", "sharklasers.com"]);
const ROLE = /^(info|contact|hello|hi|office|admin|support|sales|enquiries|inquiries|booking|bookings|reception|team|mail|service|appointments)@/i;
const mxCache = new Map<string, Promise<boolean | null>>();

/** Big mailbox providers: always accept mail, no lookup needed. */
const KNOWN_MAIL = new Set([
  "gmail.com", "googlemail.com", "hotmail.com", "outlook.com", "live.com", "msn.com", "yahoo.com", "ymail.com", "icloud.com",
  "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "web.de", "zoho.com", "yandex.com", "mail.com",
]);

// Some machines point Node's resolver at a local proxy (e.g. 127.0.0.1) that refuses MX queries.
// When that happens we ask public resolvers instead (DNS_SERVERS in .env overrides them).
const publicResolver = new dns.Resolver({ timeout: 4000, tries: 2 });
publicResolver.setServers((process.env.DNS_SERVERS || "1.1.1.1,8.8.8.8").split(",").map((s) => s.trim()).filter(Boolean));

/** "No such domain / no record" means a real answer; anything else is a network problem. */
const isAnswer = (e: unknown) => ["ENOTFOUND", "ENODATA", "ENONAME"].includes((e as { code?: string }).code ?? "");

async function hasMailRecord(r: Pick<typeof dns, "resolveMx" | "resolve4">, d: string): Promise<boolean> {
  try {
    const mx = await r.resolveMx(d);
    if (mx.some((m) => m.exchange && m.exchange !== ".")) return true;
  } catch (e) {
    if (!isAnswer(e)) throw e;
  }
  try {
    return (await r.resolve4(d)).length > 0; // RFC 5321 fallback: A record
  } catch (e) {
    if (isAnswer(e)) return false;
    throw e;
  }
}

/** Does the email's domain accept mail? true / false, or null when DNS couldn't be reached (unknown). */
export function domainAcceptsMail(domain: string): Promise<boolean | null> {
  const d = domain.toLowerCase();
  if (KNOWN_MAIL.has(d)) return Promise.resolve(true);
  if (!mxCache.has(d)) {
    mxCache.set(
      d,
      hasMailRecord(dns, d)
        .catch(() => hasMailRecord(publicResolver, d))
        .catch(() => null),
    );
  }
  return mxCache.get(d)!;
}

type Row = { kind: SiteContact["kind"]; value: string; source: string; confidence: number; mx_ok: boolean | null; is_role: boolean | null };

/** Rebuild the contacts table for one business from listing data + website findings. */
export async function enrichContacts(businessId: string): Promise<void> {
  const { rows } = await pool.query<{
    phone: string | null; email: string | null; socials: string[]; sources: string[]; country_code: string | null;
    website: string | null; site_contacts: SiteContact[] | null; final_url: string | null;
  }>(
    `SELECT b.phone, b.email, b.socials, b.sources, b.country_code, b.website, a.site_contacts, a.final_url
     FROM businesses b LEFT JOIN audits a ON a.business_id = b.id WHERE b.id = $1`,
    [businessId],
  );
  const b = rows[0];
  if (!b) return;
  const listing = `listing:${b.sources.join("+")}`;
  const site = b.site_contacts ?? [];
  const siteHost = hostOf(b.final_url ?? b.website ?? "") ?? null;
  const out = new Map<string, Row>();
  const put = (r: Row) => {
    const key = `${r.kind}|${r.value}`;
    const prev = out.get(key);
    if (!prev) out.set(key, r);
    else if (r.confidence > prev.confidence) out.set(key, { ...r, confidence: Math.min(0.98, r.confidence + 0.05) });
    else prev.confidence = Math.min(0.98, prev.confidence + 0.05); // seen in two places
  };

  // Phones (+ WhatsApp)
  const phoneIn: { raw: string; source: string; conf: number }[] = [];
  if (b.phone) phoneIn.push({ raw: b.phone, source: listing, conf: 0.7 });
  for (const c of site.filter((c) => c.kind === "phone")) phoneIn.push({ raw: c.value, source: `website:${c.path}`, conf: 0.8 });
  for (const p of phoneIn) {
    const e = toE164(p.raw, b.country_code);
    if (!e) continue;
    put({ kind: "phone", value: e, source: p.source, confidence: p.conf, mx_ok: null, is_role: null });
    if (likelyWhatsApp(e)) put({ kind: "whatsapp", value: e, source: "inferred:mobile number", confidence: 0.6, mx_ok: null, is_role: null });
  }
  for (const c of site.filter((c) => c.kind === "whatsapp")) {
    const e = toE164(c.value, b.country_code);
    if (e) put({ kind: "whatsapp", value: e, source: `website:${c.path}`, confidence: 0.95, mx_ok: null, is_role: null });
  }

  // Emails
  const emailIn: { v: string; source: string; conf: number }[] = [];
  if (b.email) emailIn.push({ v: b.email, source: listing, conf: 0.6 });
  for (const c of site.filter((c) => c.kind === "email")) emailIn.push({ v: c.value, source: `website:${c.path}`, conf: 0.8 });
  for (const e of emailIn) {
    const v = e.v.trim().toLowerCase();
    const m = v.match(/^[^@\s]+@([a-z0-9.-]+\.[a-z]{2,})$/);
    if (!m) continue;
    const domain = m[1];
    if (DISPOSABLE.has(domain)) continue;
    const mxOk = await domainAcceptsMail(domain);
    let conf = e.conf;
    if (siteHost && (domain === siteHost || siteHost.endsWith(`.${domain}`))) conf += 0.15;
    if (mxOk === false) conf = 0.1; // null = couldn't check: keep the source-based confidence
    put({ kind: "email", value: v, source: e.source, confidence: Math.min(0.98, conf), mx_ok: mxOk, is_role: ROLE.test(v) });
  }

  // Social profiles
  for (const s of b.socials ?? []) put({ kind: "social", value: s, source: listing, confidence: 0.6, mx_ok: null, is_role: null });
  for (const c of site.filter((c) => c.kind === "social")) {
    const h = hostOf(c.value);
    if (h && isSocialHost(h)) put({ kind: "social", value: c.value, source: `website:${c.path}`, confidence: 0.85, mx_ok: null, is_role: null });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM contacts WHERE business_id = $1", [businessId]);
    for (const r of out.values()) {
      await client.query(
        `INSERT INTO contacts (business_id, kind, value, source, confidence, mx_ok, is_role, verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
        [businessId, r.kind, r.value, r.source, Math.round(r.confidence * 100) / 100, r.mx_ok, r.is_role],
      );
    }
    // Keep the headline email on the business in sync with the best verified one.
    const best = [...out.values()].filter((r) => r.kind === "email" && r.mx_ok !== false).sort((x, y) => y.confidence - x.confidence)[0];
    if (best) await client.query("UPDATE businesses SET email = $2 WHERE id = $1", [businessId, best.value]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
