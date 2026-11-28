// Dev tool: audit raw URLs without touching the database.
// Usage: npx tsx scripts/dev/audit-probe.ts <url> [url...]
import { fetchPage, FetchError } from "../../worker/audit/net";
import { parsePage } from "../../worker/audit/html";
import { detectTech, hasBookingSignal } from "../../worker/audit/tech";

async function main() {
  for (const url of process.argv.slice(2)) {
    const t = Date.now();
    try {
      const p = await fetchPage(url);
      const f = parsePage(p.html);
      const tech = detectTech(p.html, p.headers, p.setCookieNames);
      console.log(JSON.stringify({
        url, final: p.finalUrl, status: p.status, ms: Date.now() - t, ttfb: p.ttfbMs, kb: Math.round(p.bytes / 1024),
        title: f.title?.slice(0, 60), desc: !!f.metaDescription, h1: f.h1Count, viewport: f.hasViewport, year: f.copyrightYear,
        text: f.visibleText.length, legacy: f.legacyHtml, form: f.hasContactForm, tel: f.hasTelLink, parked: f.parked,
        booking: hasBookingSignal(p.html, f.visibleText, tech), socials: f.socials.length, emails: f.emails,
        tech: tech.map((x) => x.name + (x.version ? "@" + x.version : "")),
      }));
    } catch (e) {
      const k = e instanceof FetchError ? e.kind : "?";
      console.log(JSON.stringify({ url, error: k, msg: String((e as Error).message).slice(0, 90), ms: Date.now() - t }));
    }
  }
}
main();
