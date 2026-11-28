import { pool } from "../../src/lib/db";
import { getNiche } from "../../src/lib/niches";
import { computeScores, type AuditFacts, type Reachability, type TechItem } from "../../src/lib/scoring";
import { fetchPage, FetchError, type FetchResult } from "./net";
import { parsePage, type PageFacts } from "./html";
import { detectTech, hasBookingSignal } from "./tech";
import { runLighthouse } from "./lighthouse";
import { crawlContacts, enrichContacts, type SiteContact } from "../enrich/contacts";

type BizRow = {
  id: string;
  search_id: string;
  website: string | null;
  website_status: "none" | "social_only" | "has_site";
  socials: string[];
  email: string | null;
  is_chain: boolean;
  niche: string;
};

type AuditRow = {
  reachability: Reachability | null;
  https: boolean | null;
  ssl_ok: boolean | null;
  response_ms: number | null;
  final_url: string | null;
  title: string | null;
  meta_description: string | null;
  h1_count: number | null;
  has_viewport: boolean | null;
  copyright_year: number | null;
  visible_text_chars: number | null;
  legacy_html: string[];
  has_booking: boolean | null;
  has_contact_form: boolean | null;
  has_tel_link: boolean | null;
  site_socials: string[];
  tech: TechItem[];
  lighthouse: AuditFacts["lighthouse"];
};

async function loadBusiness(id: string): Promise<BizRow | null> {
  const { rows } = await pool.query<BizRow>(
    `SELECT b.id, b.search_id, b.website, b.website_status, b.socials, b.email, b.is_chain, s.niche
     FROM businesses b JOIN searches s ON s.id = b.search_id WHERE b.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

/** Recompute issues + scores from what is stored, and save them. */
export async function rescore(businessId: string): Promise<void> {
  const biz = await loadBusiness(businessId);
  if (!biz) return;
  const { rows } = await pool.query<AuditRow & { status: string }>("SELECT * FROM audits WHERE business_id = $1", [businessId]);
  const a = rows[0];
  const facts: AuditFacts | null =
    a && a.reachability
      ? {
          reachability: a.reachability,
          https: a.https,
          sslOk: a.ssl_ok,
          responseMs: a.response_ms,
          finalUrl: a.final_url,
          title: a.title,
          metaDescription: a.meta_description,
          h1Count: a.h1_count,
          hasViewport: a.has_viewport,
          copyrightYear: a.copyright_year,
          visibleTextChars: a.visible_text_chars,
          legacyHtml: a.legacy_html,
          hasBooking: a.has_booking,
          hasContactForm: a.has_contact_form,
          hasTelLink: a.has_tel_link,
          siteSocials: a.site_socials,
          tech: a.tech,
          lighthouse: a.lighthouse,
        }
      : null;
  const result = computeScores({
    websiteStatus: biz.website_status,
    isChain: biz.is_chain,
    dataSocials: biz.socials,
    bookingNiche: !!getNiche(biz.niche)?.booking,
    audit: facts,
  });
  await pool.query(
    `INSERT INTO audits (business_id, status, issues) VALUES ($1, 'done', $2)
     ON CONFLICT (business_id) DO UPDATE SET issues = EXCLUDED.issues`,
    [businessId, JSON.stringify(result.issues)],
  );
  await pool.query("UPDATE businesses SET website_score = $2, marketing_score = $3 WHERE id = $1", [
    businessId,
    result.websiteScore,
    result.marketingScore,
  ]);
}

function withScheme(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

type Probe =
  | { ok: true; page: FetchResult; sslOk: boolean }
  | { ok: false; reachability: Reachability; error: string; sslOk: boolean | null };

/** Fetch the site, falling back from https to http on certificate errors (and vice versa). */
async function probe(url: string): Promise<Probe> {
  let sslOk: boolean | null = null;
  try {
    const page = await fetchPage(url);
    sslOk = new URL(page.finalUrl).protocol === "https:" ? true : null;
    return { ok: true, page, sslOk: sslOk ?? true };
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError("other", String(e));
    const u = new URL(url);
    if (err.kind === "ssl" || (err.kind === "refused" && u.protocol === "https:")) {
      sslOk = err.kind === "ssl" ? false : null;
      u.protocol = "http:";
      try {
        const page = await fetchPage(u.toString());
        return { ok: true, page, sslOk: sslOk ?? true };
      } catch {
        return err.kind === "ssl"
          ? { ok: false, reachability: "ssl_error", error: err.message, sslOk: false }
          : { ok: false, reachability: "down", error: err.message, sslOk };
      }
    }
    const map: Record<FetchError["kind"], Reachability> = {
      dns: "dns_error",
      timeout: "timeout",
      ssl: "ssl_error",
      refused: "down",
      private: "invalid_url",
      invalid: "invalid_url",
      other: "down",
    };
    return { ok: false, reachability: map[err.kind], error: err.message, sslOk };
  }
}

const CHALLENGE = /cf-chl|challenge-platform|captcha|just a moment|attention required|access denied|incapsula|perimeterx|ddos-guard/i;
/** Hosting error pages served with HTTP 200. */
const ERROR_PAGE = /\b(page cannot be displayed|service (?:is )?unavailable|website (?:is )?(?:temporarily )?unavailable|error establishing a database connection|bandwidth limit exceeded|site (?:is )?(?:temporarily )?offline|this account has been suspended|web server is returning an unknown error|origin is unreachable)\b/i;

type Snapshot = { reachability: string | null; tech: TechItem[] | null; status: string } | undefined;
const DEAD = new Set(["down", "dns_error", "timeout", "parked"]);
const platformOf = (tech: TechItem[] | null) =>
  (tech ?? []).filter((t) => t.category === "cms" || t.category === "builder" || t.category === "ecommerce").map((t) => t.name).sort();

/** Compare an earlier audit with the new one and raise alerts for changes that matter for a pitch. */
async function detectChanges(businessId: string, before: Snapshot): Promise<void> {
  if (!before || before.status !== "done" || !before.reachability) return; // first audit: nothing to compare
  const { rows } = await pool.query<{ reachability: string | null; tech: TechItem[]; final_url: string | null }>(
    "SELECT reachability, tech, final_url FROM audits WHERE business_id = $1 AND status = 'done'",
    [businessId],
  );
  const after = rows[0];
  if (!after?.reachability) return;
  const add = (kind: string, detail: string) =>
    pool.query("INSERT INTO alerts (business_id, kind, detail) VALUES ($1, $2, $3)", [businessId, kind, detail]);
  if (before.reachability === "ok" && DEAD.has(after.reachability)) {
    await add("site_down", `Website stopped working (${after.reachability.replace("_", " ")}). Good moment to offer a rebuild.`);
  } else if (DEAD.has(before.reachability) && after.reachability === "ok") {
    await add("site_back", "Website is working again. Check if someone else rebuilt it.");
  } else if (before.reachability === "ok" && after.reachability === "ok") {
    const a = platformOf(before.tech), b = platformOf(after.tech);
    if (a.length && b.length && a.join() !== b.join()) {
      await add("platform_changed", `Platform changed: ${a.join(", ")} → ${b.join(", ")}. They are investing in their site.`);
    }
  }
}

/** Full website audit for one business, plus change alerts against the previous audit. Safe to run again. */
export async function auditBusiness(businessId: string): Promise<void> {
  const before = await pool.query<{ reachability: string | null; tech: TechItem[] | null; status: string }>(
    "SELECT reachability, tech, status FROM audits WHERE business_id = $1",
    [businessId],
  );
  await runAudit(businessId);
  await detectChanges(businessId, before.rows[0]);
  await pool.query("UPDATE businesses SET last_change_check = now() WHERE id = $1", [businessId]);
}

async function runAudit(businessId: string): Promise<void> {
  const biz = await loadBusiness(businessId);
  if (!biz) return;

  if (biz.website_status !== "has_site" || !biz.website) {
    await rescore(businessId);
    await enrichContacts(businessId);
    return;
  }

  const startUrl = withScheme(biz.website);
  await pool.query(
    `INSERT INTO audits (business_id, status, checked_url) VALUES ($1, 'running', $2)
     ON CONFLICT (business_id) DO UPDATE SET status = 'running', checked_url = $2, error = NULL`,
    [businessId, startUrl],
  );

  try {
    let result = await probe(startUrl);

    // Follow a <meta refresh> or a tiny JavaScript redirect once (common on parked or moved domains).
    let parkedRedirect = false;
    if (result.ok) {
      const facts0 = parsePage(result.page.html);
      const jsRedirect =
        result.page.html.length < 3000
          ? result.page.html.match(/(?:window\.|document\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']|location\.replace\(\s*["']([^"']+)["']\s*\)/i)
          : null;
      const target = facts0.visibleText.length < 500 ? (facts0.metaRefreshUrl ?? jsRedirect?.[1] ?? jsRedirect?.[2] ?? null) : null;
      // A refresh into a captcha (e.g. SiteGround "sgcaptcha") is bot protection: stop here, the page is classified as blocked below.
      if (target && !CHALLENGE.test(target)) {
        const next = new URL(target, result.page.finalUrl).toString();
        // "/lander" is the landing path of GoDaddy/Afternic domain parking.
        if (/^\/lander\b/i.test(new URL(next).pathname)) parkedRedirect = true;
        const followed = await probe(next);
        if (followed.ok) result = followed;
      }
    }

    if (!result.ok) {
      await saveAudit(businessId, { reachability: result.reachability, ssl_ok: result.sslOk, error: result.error, site_contacts: "[]" });
      await rescore(businessId);
      await enrichContacts(businessId);
      return;
    }

    const page = result.page;
    const facts: PageFacts = parsePage(page.html);
    const tech = detectTech(page.html, page.headers, page.setCookieNames);
    // Pages that load script bundles (React/Vite/Wix...) render their text in the browser.
    const loadsScripts = /<script\b[^>]*\bsrc=/i.test(page.html) || /<script\b[^>]*type=["']module["']/i.test(page.html);

    let reachability: Reachability = "ok";
    if (page.status >= 500 || page.status === 404 || page.status === 410) reachability = "down";
    else if (page.status === 401 || page.status === 403 || page.status === 429 || (page.status >= 400 && CHALLENGE.test(page.html))) reachability = "blocked";
    else if (page.status < 300 && facts.visibleText.length < 800 && (CHALLENGE.test(facts.title ?? "") || CHALLENGE.test(facts.metaRefreshUrl ?? ""))) reachability = "blocked";
    else if (facts.visibleText.length < 600 && ERROR_PAGE.test(facts.visibleText + " " + (facts.title ?? ""))) reachability = "down";
    else if (facts.parked || parkedRedirect) reachability = "parked";

    let https = new URL(page.finalUrl).protocol === "https:";
    if (!https && reachability === "ok") {
      // Site served over http: does an https version work at all?
      const u = new URL(page.finalUrl);
      u.protocol = "https:";
      try {
        await fetchPage(u.toString(), 12_000);
        https = true; // https works but isn't the default; not worth flagging
      } catch {
        https = false;
      }
    }

    // Contact details: home page + up to 3 contact/about pages (only for real, reachable sites).
    const crawl = reachability === "ok" ? await crawlContacts(page.finalUrl, facts) : { contacts: [], pages: [] };
    const uniq = (kind: SiteContact["kind"]) => [...new Set(crawl.contacts.filter((c) => c.kind === kind).map((c) => c.value))];

    await saveAudit(businessId, {
      reachability,
      final_url: page.finalUrl,
      http_status: page.status,
      https,
      ssl_ok: result.sslOk,
      response_ms: page.ttfbMs,
      html_bytes: page.bytes,
      title: facts.title?.slice(0, 300) ?? null,
      meta_description: facts.metaDescription?.slice(0, 500) ?? null,
      h1_count: facts.h1Count,
      has_viewport: facts.hasViewport,
      lang: facts.lang,
      copyright_year: facts.copyrightYear,
      // For script-rendered pages a low static text count means "unknown", not "empty".
      visible_text_chars: facts.visibleText.length < 300 && loadsScripts ? null : facts.visibleText.length,
      legacy_html: facts.legacyHtml,
      has_booking: hasBookingSignal(page.html, facts.visibleText, tech),
      has_contact_form: facts.hasContactForm,
      has_tel_link: facts.hasTelLink,
      site_socials: crawl.contacts.length ? uniq("social") : facts.socials,
      site_emails: crawl.contacts.length ? uniq("email") : facts.emails,
      site_phones: crawl.contacts.length ? uniq("phone") : facts.phones,
      site_whatsapp: uniq("whatsapp"),
      site_contacts: JSON.stringify(crawl.contacts.slice(0, 60)),
      pages_crawled: crawl.pages,
      tech: JSON.stringify(tech),
    });

    await rescore(businessId);
    await enrichContacts(businessId);
  } catch (e) {
    await pool.query("UPDATE audits SET status = 'failed', error = $2, audited_at = now() WHERE business_id = $1", [
      businessId,
      (e instanceof Error ? e.message : String(e)).slice(0, 500),
    ]);
  }
}

async function saveAudit(businessId: string, fields: Record<string, unknown>) {
  const cols = Object.keys(fields);
  const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
  await pool.query(
    `UPDATE audits SET ${sets}, status = 'done', audited_at = now() WHERE business_id = $1`,
    [businessId, ...cols.map((c) => fields[c])],
  );
}

/** Lighthouse speed test for one business, then rescore. */
export async function speedTestBusiness(businessId: string): Promise<void> {
  const { rows } = await pool.query<{ final_url: string | null; reachability: string | null }>(
    "SELECT final_url, reachability FROM audits WHERE business_id = $1",
    [businessId],
  );
  const a = rows[0];
  if (!a?.final_url || a.reachability !== "ok") {
    await pool.query("UPDATE audits SET lighthouse_status = 'failed', lighthouse_error = 'Site not reachable' WHERE business_id = $1", [businessId]);
    return;
  }
  await pool.query("UPDATE audits SET lighthouse_status = 'running', lighthouse_error = NULL WHERE business_id = $1", [businessId]);
  try {
    const lh = await runLighthouse(a.final_url);
    await pool.query(
      "UPDATE audits SET lighthouse_status = 'done', lighthouse = $2, lighthouse_at = now() WHERE business_id = $1",
      [businessId, JSON.stringify(lh)],
    );
    await rescore(businessId);
  } catch (e) {
    await pool.query("UPDATE audits SET lighthouse_status = 'failed', lighthouse_error = $2 WHERE business_id = $1", [
      businessId,
      (e instanceof Error ? e.message : String(e)).slice(0, 500),
    ]);
  }
}
