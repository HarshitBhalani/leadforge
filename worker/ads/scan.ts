import { createRequire } from "node:module";
import { join } from "node:path";
import { isIP } from "node:net";
import type { Browser } from "puppeteer-core";
import { pool } from "../../src/lib/db";
import { classifyRequests, pickSocials } from "../../src/lib/ads";
import { chromePath } from "../outreach/chrome";
import { isPrivateIp, AUDIT_UA } from "../audit/net";

const projectRequire = createRequire(join(process.cwd(), "package.json"));
let browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (browser?.connected) return browser;
  const puppeteer = projectRequire("puppeteer-core") as typeof import("puppeteer-core");
  browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    args: [
      "--no-first-run",
      "--disable-gpu",
      // Refuse local names so a site can't make us probe this machine's network.
      '--host-resolver-rules=MAP localhost ~NOTFOUND, MAP *.local ~NOTFOUND, MAP *.internal ~NOTFOUND',
    ],
  });
  return browser;
}

// Only platforms that are always a real shop. WooCommerce / Squarespace / Wix often exist without products,
// so for those we need to see actual products on the page (see the page check below).
const SHOP_TECH = ["Shopify", "BigCommerce"];

/**
 * Visit the website once in a real browser and record which ad/analytics endpoints it calls (this also catches
 * pixels loaded through Google Tag Manager), its social profile links and whether it has an online shop.
 * Businesses without a working site get their socials from the listing data only.
 */
export async function scanAds(businessId: string): Promise<void> {
  const { rows } = await pool.query<{ website: string | null; website_status: string; socials: string[]; reachability: string | null; final_url: string | null; site_socials: string[] | null; tech: { name: string }[] | null }>(
    `SELECT b.website, b.website_status, b.socials, a.reachability, a.final_url, a.site_socials, a.tech
     FROM businesses b LEFT JOIN audits a ON a.business_id = b.id WHERE b.id = $1`,
    [businessId],
  );
  const b = rows[0];
  if (!b) return;
  const known = [...(b.socials ?? []), ...(b.site_socials ?? [])];
  const shopFromAudit = (b.tech ?? []).find((t) => SHOP_TECH.includes(t.name))?.name ?? null;

  await pool.query(
    `INSERT INTO ad_scans (business_id, status) VALUES ($1, 'running')
     ON CONFLICT (business_id) DO UPDATE SET status = 'running', error = NULL`,
    [businessId],
  );

  const save = (pixels: string[], analytics: string[], socials: object, shop: string | null, error: string | null) =>
    pool.query(
      `UPDATE ad_scans SET status = $2, pixels = $3, analytics = $4, socials = $5, shop = $6, error = $7, scanned_at = now() WHERE business_id = $1`,
      [businessId, error ? "failed" : "done", pixels, analytics, JSON.stringify(socials), shop, error],
    );

  const url = b.final_url ?? (b.website ? (/^https?:\/\//i.test(b.website) ? b.website : `https://${b.website}`) : null);
  if (b.website_status !== "has_site" || !url || (b.reachability && b.reachability !== "ok")) {
    await save([], [], pickSocials(known), null, null);
    return;
  }

  const requests: string[] = [];
  const br = await getBrowser();
  const ctx = await br.createBrowserContext(); // fresh cookies/storage per site
  const page = await ctx.newPage();
  // Hard cap per site: a stuck page (endless redirects, dialogs, heavy scripts) is abandoned after 45 s.
  let timer: NodeJS.Timeout | undefined;
  const hardLimit = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("Scan timed out (45 s)")), 45_000); });
  try {
    page.setDefaultTimeout(15_000);
    page.on("dialog", (d) => void d.dismiss().catch(() => {}));
    await Promise.race([hardLimit, (async () => {
    await page.setUserAgent(AUDIT_UA);
    await page.setViewport({ width: 1280, height: 900 });
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      let u: URL;
      try {
        u = new URL(r.url());
      } catch {
        return void r.abort();
      }
      const host = u.hostname.replace(/^\[|\]$/g, "");
      if (u.protocol === "file:" || (isIP(host) && isPrivateIp(host))) return void r.abort();
      requests.push(r.url());
      // Heavy media isn't needed to see which tags fire.
      if (["image", "media", "font"].includes(r.resourceType())) return void r.abort();
      r.continue();
    });
    await page.goto(url, { waitUntil: "networkidle2", timeout: 25_000 }).catch(() => {});
    // Many pixels fire a few seconds after load or after the first scroll.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2)).catch(() => {});
    await new Promise((r) => setTimeout(r, 4000));
    const links: string[] = await page.$$eval("a[href]", (as) => as.map((a) => (a as HTMLAnchorElement).href)).catch(() => []);
    const shopInPage: string | null = await page
      .evaluate(() => {
        const w = window as unknown as Record<string, unknown>;
        if (w.Shopify && document.querySelector("a[href*='/products/'], form[action*='/cart/add']")) return "Shopify";
        // A shop needs real products: prices, add-to-cart buttons or product pages. A bare cart icon is not enough
        // (Squarespace and many themes show one on every site).
        const products = document.querySelectorAll(".woocommerce-Price-amount, .add_to_cart_button, a[href*='/product/'], .ProductList-item, [data-product-id], form[action*='/cart/add'], [itemtype*='schema.org/Product']").length;
        const addToCart = Array.from(document.querySelectorAll("button, a")).some((el) => /^\s*(add to (cart|bag|basket)|buy now|shop now)\s*$/i.test(el.textContent ?? ""));
        if (products >= 2 || (products >= 1 && addToCart)) return document.querySelector(".woocommerce-Price-amount, .add_to_cart_button") ? "WooCommerce" : "Online store";
        return null;
      })
      .catch(() => null);

    const { pixels, analytics } = classifyRequests(requests);
    await save(pixels, analytics, pickSocials([...known, ...links]), shopFromAudit ?? shopInPage, null);
    })()]);
  } catch (e) {
    await save([], [], pickSocials(known), shopFromAudit, (e instanceof Error ? e.message : String(e)).slice(0, 300));
  } finally {
    clearTimeout(timer);
    await ctx.close().catch(() => {});
  }
}

export async function closeAdsBrowser() {
  await browser?.close().catch(() => {});
  browser = null;
}
