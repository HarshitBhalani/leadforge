import { createRequire } from "node:module";
import { join } from "node:path";
import { isIP } from "node:net";
import type { Browser } from "puppeteer-core";
import { pool } from "../../src/lib/db";
import { classifyRequests, pickSocials } from "../../src/lib/ads";
import { chromePath } from "../outreach/chrome";
import { isPrivateIp, AUDIT_UA } from "../audit/net";
import { recomputeMetaScore } from "../../src/lib/meta-db";
import type { Trust } from "../../src/lib/meta";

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

  const save = async (pixels: string[], analytics: string[], socials: object, shop: string | null, error: string | null, site: SiteFacts = EMPTY_SITE) => {
    await pool.query(
      `UPDATE ad_scans SET status = $2, pixels = $3, analytics = $4, socials = $5, shop = $6, error = $7,
         products = $8, trust = $9, description = $10, founder = $11, scanned_at = now() WHERE business_id = $1`,
      [businessId, error ? "failed" : "done", pixels, analytics, JSON.stringify(socials), shop, error,
       site.products, JSON.stringify(site.trust), site.description, site.founder],
    );
    await recomputeMetaScore(businessId);
  };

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
        // Product links only count on the site's own domain (cookie banners and widgets link to their own /product/ pages).
        const ownProductLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href*='/product/'], a[href*='/products/']"))
          .filter((a) => a.hostname.replace(/^www\./, "") === location.hostname.replace(/^www\./, "")).length;
        const products = ownProductLinks + document.querySelectorAll(".woocommerce-Price-amount, .add_to_cart_button, .ProductList-item, [data-product-id], form[action*='/cart/add'], [itemtype*='schema.org/Product']").length;
        const addToCart = Array.from(document.querySelectorAll("button, a")).some((el) => /^\s*(add to (cart|bag|basket)|buy now|shop now)\s*$/i.test(el.textContent ?? ""));
        if (products >= 2 || (products >= 1 && addToCart)) return document.querySelector(".woocommerce-Price-amount, .add_to_cart_button") ? "WooCommerce" : "Online store";
        return null;
      })
      .catch(() => null);
    // tsx/esbuild wraps named inner functions in __name(); give the page a no-op so the serialized function runs.
    await page.evaluate("globalThis.__name = globalThis.__name || ((f) => f)").catch(() => {});
    const inPage = await page.evaluate(collectSiteFacts).catch(() => null);

    const { pixels, analytics } = classifyRequests(requests);
    const shop = shopFromAudit ?? shopInPage;
    const site: SiteFacts = inPage
      ? {
          products: shop ? inPage.products : null,
          trust: { ...inPage.trust, reviews: inPage.trust.reviews || requests.some((r) => REVIEW_HOSTS.test(hostOf(r))) },
          description: inPage.description,
          founder: inPage.founder,
        }
      : EMPTY_SITE;
    await save(pixels, analytics, pickSocials([...known, ...links]), shop, null, site);
    })()]);
  } catch (e) {
    await save([], [], pickSocials(known), shopFromAudit, (e instanceof Error ? e.message : String(e)).slice(0, 300));
  } finally {
    clearTimeout(timer);
    await ctx.close().catch(() => {});
  }
}

type SiteFacts = { products: number | null; trust: Trust; description: string | null; founder: string | null };
const EMPTY_SITE: SiteFacts = { products: null, trust: {}, description: null, founder: null };

/** Review apps: a request to one of these means the store has a review widget installed. */
const REVIEW_HOSTS = /(^|\.)(judge\.me|yotpo\.com|trustpilot\.com|okendo\.io|stamped\.io|loox\.io|reviews\.io|reviews\.co\.uk)$/i;

function hostOf(u: string): string {
  try {
    return new URL(u).hostname;
  } catch {
    return "";
  }
}

/**
 * Runs inside the page (no outer variables, no named inner functions: it is serialized by puppeteer).
 * Strict patterns on purpose: a missed signal is better than a wrong one.
 */
function collectSiteFacts(): { products: number; trust: Trust; description: string | null; founder: string | null } {
  const own = location.hostname.replace(/^www\./, "");
  const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))
    .filter((a) => /^https?:$/.test(a.protocol) && a.hostname.replace(/^www\./, "") === own);
  const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const path = (a: HTMLAnchorElement) => a.pathname.toLowerCase().replace(/\/+$/, "");

  // Products: distinct own-domain product URLs, plus product cards that don't contain such a link.
  const productUrls = new Set<string>();
  for (const a of anchors) {
    if (/\/products?\/[^/]+/i.test(a.pathname) && !/\/products?\/?$/i.test(a.pathname)) productUrls.add(a.hostname.replace(/^www\./, "") + path(a));
  }
  let cards = 0;
  document.querySelectorAll("[data-product-id], [itemtype*='schema.org/Product'], .ProductList-item, li.product").forEach((el) => {
    if (!el.querySelector("a[href*='/product/'], a[href*='/products/']") && !el.closest("a[href*='/product/'], a[href*='/products/']")) cards++;
  });
  const products = Math.min(200, productUrls.size + cards);

  // JSON-LD: ratings and the organization's founder.
  let rated = false;
  let founder: string | null = null;
  const stack: unknown[] = [];
  document.querySelectorAll("script[type='application/ld+json']").forEach((s) => {
    try { stack.push(JSON.parse(s.textContent ?? "")); } catch { /* invalid JSON-LD */ }
  });
  let guard = 0;
  while (stack.length && guard++ < 2000) {
    const o = stack.pop();
    if (Array.isArray(o)) { stack.push(...o); continue; }
    if (!o || typeof o !== "object") continue;
    const r = o as Record<string, unknown>;
    const ar = r.aggregateRating as Record<string, unknown> | undefined;
    if (ar && typeof ar === "object" && Number(ar.reviewCount ?? ar.ratingCount ?? 0) > 0) rated = true;
    const types = ([] as unknown[]).concat(r["@type"] ?? []).map(String);
    if (!founder && r.founder && types.some((t) => /Organization|Corporation|Store|LocalBusiness|Brand/i.test(t))) {
      const f = ([] as unknown[]).concat(r.founder)[0];
      const name = typeof f === "string" ? f : f && typeof f === "object" ? (f as Record<string, unknown>).name : null;
      if (typeof name === "string" && name.trim().length >= 3 && name.trim().length <= 80) founder = name.trim();
    }
    for (const v of Object.values(r)) if (v && typeof v === "object") stack.push(v);
  }

  const reviewWidget = !!document.querySelector(
    ".jdgm-widget, .jdgm-preview-badge, .yotpo-widget-instance, .yotpo, .trustpilot-widget, .okeReviews, .stamped-main-widget, .stamped-product-reviews-badge, .loox-rating, #looxReviews, .reviewsio-carousel-widget, .ruk_rating_snippet",
  );
  const linkMatch = (textRe: RegExp, pathRe: RegExp) => anchors.find((a) => textRe.test(text(a)) || pathRe.test(path(a)));

  const returns = linkMatch(
    /^(returns?|refunds?|returns?( policy)?\s*(&|and)\s*(refunds?|exchanges?)( policy)?|(return|refund|returns|exchange) policy|shipping\s*(&|and)\s*returns?)$/i,
    /(refund-policy|return-policy|returns-policy|shipping-(and-)?returns|\/returns?(-and-(refunds?|exchanges?))?|\/refunds?)$/,
  );
  const shipping = linkMatch(
    /^(shipping|delivery)( (policy|info|information|& returns|and returns))?$/i,
    /(shipping-policy|delivery-policy|\/shipping(-info|-information|-(and-)?returns)?|\/delivery(-info|-information)?)$/,
  );
  const about = linkMatch(/^(about|about us|our story|who we are|meet the (founder|team|maker)s?)$/i, /\/(pages\/)?(about|about-us|our-story|who-we-are)$/);
  const contact = linkMatch(/^(contact|contact us|get in touch)$/i, /\/(pages\/)?(contact|contact-us)$/);
  const checkout = anchors.some((a) => /^\/(cart|checkout|basket|bag)$/.test(path(a)))
    || !!document.querySelector("form[action*='/cart/add'], form[action*='/cart'], .add_to_cart_button");

  // Offers: only announcement/promo bars and the header, where stores advertise current deals.
  const promo = Array.from(document.querySelectorAll("[class*='announcement'], [id*='announcement'], [class*='promo-bar'], [class*='promo_bar'], [class*='top-bar'], header"))
    .map(text).join(" ").slice(0, 5000);
  const offer = /\b\d{1,2}\s?% off\b|\bsale\b|free (shipping|delivery)|discount code|\buse code\b|\bpromo code\b/i.test(promo);

  const meta = document.querySelector<HTMLMetaElement>("meta[name='description' i]")?.content
    || document.querySelector<HTMLMetaElement>("meta[property='og:description']")?.content || "";
  const description = meta.replace(/\s+/g, " ").trim().slice(0, 300) || null;

  return {
    products,
    trust: { reviews: rated || reviewWidget, returns: !!returns, shipping: !!shipping, about: !!about, contactUrl: contact ? contact.href.split("#")[0] : null, offer, checkout },
    description,
    founder,
  };
}

export async function closeAdsBrowser() {
  await browser?.close().catch(() => {});
  browser = null;
}
