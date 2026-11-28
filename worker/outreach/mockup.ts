import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { pool } from "../../src/lib/db";
import { mockupHtml } from "../../src/lib/mockup";
import { displayPhone, likelyWhatsApp, toE164 } from "../../src/lib/phone";
import type { Lang } from "../../src/lib/countries";
import { chromePath } from "./chrome";
import { loadLead, loadSender } from "./load";

const projectRequire = createRequire(join(process.cwd(), "package.json"));
export const MOCKUP_DIR = join(process.cwd(), "data", "mockups");

/** Render the concept homepage and save desktop + mobile screenshots (data/mockups/<id>.png, <id>-m.png). */
export async function renderMockup(businessId: string): Promise<void> {
  const lead = await loadLead(businessId);
  if (!lead) return;
  const { rows } = await pool.query<{ lang: Lang }>("SELECT lang FROM mockups WHERE business_id = $1", [businessId]);
  const lang = rows[0]?.lang ?? "en";
  await pool.query("UPDATE mockups SET status = 'running', error = NULL, updated_at = now() WHERE business_id = $1", [businessId]);

  try {
    const sender = await loadSender(lead.created_by);
    const e164 = toE164(lead.phone, lead.country_code);
    const html = mockupHtml(
      {
        name: lead.name,
        nameLocal: lead.name_local,
        niche: lead.niche,
        city: lead.city,
        address: lead.address,
        phone: e164 ? displayPhone(e164) : null,
        whatsapp: !!likelyWhatsApp(e164),
        agency: sender.agency_name,
      },
      lang,
    );

    const puppeteer = projectRequire("puppeteer-core") as typeof import("puppeteer-core");
    const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ["--no-first-run", "--disable-gpu"] });
    try {
      await mkdir(MOCKUP_DIR, { recursive: true });
      for (const [suffix, width] of [["", 1280], ["-m", 390]] as const) {
        const page = await browser.newPage();
        // The page is our own static HTML: no scripts and no network access at all.
        await page.setJavaScriptEnabled(false);
        await page.setRequestInterception(true);
        page.on("request", (r) => (r.url().startsWith("data:") || r.url() === "about:blank" ? r.continue() : r.abort()));
        await page.setViewport({ width, height: 800, deviceScaleFactor: suffix ? 2 : 1 });
        await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
        await page.screenshot({ path: join(MOCKUP_DIR, `${businessId}${suffix}.png`) as `${string}.png`, fullPage: true });
        await page.close();
      }
    } finally {
      await browser.close();
    }
    await pool.query("UPDATE mockups SET status = 'done', file = $2, updated_at = now() WHERE business_id = $1", [businessId, `${businessId}.png`]);
  } catch (e) {
    await pool.query("UPDATE mockups SET status = 'failed', error = $2, updated_at = now() WHERE business_id = $1", [
      businessId,
      (e instanceof Error ? e.message : String(e)).slice(0, 500),
    ]);
  }
}
