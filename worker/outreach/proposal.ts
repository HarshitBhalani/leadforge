import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { pool } from "../../src/lib/db";
import { proposalHtml } from "../../src/lib/proposal";
import { chromePath } from "./chrome";
import { loadSender } from "./load";

const projectRequire = createRequire(join(process.cwd(), "package.json"));
export const PROPOSAL_DIR = join(process.cwd(), "data", "proposals");

type Row = {
  id: string; business_id: string; title: string; lang: "en" | "ar"; currency: string; price_cents: number; discount_cents: number;
  deliverables: string[]; timeline_days: number; findings: string[]; valid_until: string; created_at: Date; created_by: string;
  name: string; name_local: string | null; address: string | null; city: string | null; website: string | null;
};

const ymd = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : d.toLocaleDateString("en-CA"));

/** Print a proposal to data/proposals/<id>.pdf with headless Chrome (no scripts, no network). */
export async function renderProposalPdf(proposalId: string): Promise<void> {
  const { rows } = await pool.query<Row>(
    `SELECT p.*, b.name, b.name_local, b.address, b.city, b.website
     FROM proposals p JOIN businesses b ON b.id = p.business_id WHERE p.id = $1`,
    [proposalId],
  );
  const p = rows[0];
  if (!p) return;
  await pool.query("UPDATE proposals SET pdf_status = 'running', pdf_error = NULL WHERE id = $1", [proposalId]);
  try {
    const sender = await loadSender(p.created_by);
    const html = proposalHtml({
      lang: p.lang,
      number: `${ymd(p.created_at).replace(/-/g, "")}-${proposalId.slice(0, 4).toUpperCase()}`,
      date: ymd(p.created_at),
      validUntil: ymd(p.valid_until),
      client: { name: p.name, nameLocal: p.name_local, address: p.address, city: p.city, website: p.website },
      sender,
      title: p.title,
      findings: p.findings,
      deliverables: p.deliverables,
      timelineDays: p.timeline_days,
      priceCents: p.price_cents,
      discountCents: p.discount_cents,
      currency: p.currency,
    });
    const puppeteer = projectRequire("puppeteer-core") as typeof import("puppeteer-core");
    const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ["--no-first-run", "--disable-gpu"] });
    try {
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on("request", (r) => (r.url().startsWith("data:") || r.url() === "about:blank" ? r.continue() : r.abort()));
      await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
      await mkdir(PROPOSAL_DIR, { recursive: true });
      await page.pdf({ path: join(PROPOSAL_DIR, `${proposalId}.pdf`), format: "A4", printBackground: true, preferCSSPageSize: true });
    } finally {
      await browser.close();
    }
    await pool.query("UPDATE proposals SET pdf_status = 'done' WHERE id = $1", [proposalId]);
  } catch (e) {
    await pool.query("UPDATE proposals SET pdf_status = 'failed', pdf_error = $2 WHERE id = $1", [
      proposalId,
      (e instanceof Error ? e.message : String(e)).slice(0, 500),
    ]);
  }
}
