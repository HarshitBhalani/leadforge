/**
 * Meta Ads Clients mode (client-safe, no DB). Brands with an online store are scored on how good a client for
 * Meta (Facebook/Instagram) ads management they are, and get an email that only states facts we verified.
 *
 * Categories (from the Meta Ad Library, checked by a person, because Meta gives no API for commercial ads):
 *   A = active ads seen, B = no active ads found during research, C = research incomplete (default).
 */

export type MetaCategory = "A" | "B" | "C";
export type MetaStatus = "active" | "none" | null;
export type Priority = "high" | "medium" | "low";

export const CATEGORY_LABEL: Record<MetaCategory, string> = {
  A: "Active ads", B: "No active ads found", C: "Research incomplete",
};
export const PRIORITY_LABEL: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low" };

/** Niche keys (see niches.ts) that Meta mode is made for. */
export const META_NICHES = ["jewellery", "cosmetics", "fashion", "furniture", "wellness", "lifestyle"] as const;

export function categoryOf(status: MetaStatus): MetaCategory {
  return status === "active" ? "A" : status === "none" ? "B" : "C";
}

export type Trust = {
  reviews?: boolean; returns?: boolean; shipping?: boolean; about?: boolean; contactUrl?: string | null; offer?: boolean; checkout?: boolean;
};

export type MetaFacts = {
  name: string;
  category: string | null; // listing category / niche label
  countryCode: string | null;
  isChain: boolean;
  reachable: boolean; // website opens (audit reachability ok)
  https: boolean | null;
  hasViewport: boolean | null;
  performance: number | null; // Lighthouse 0-100, if measured
  /** Found by a product-brand niche search (jewellery, fashion...) or a custom keyword. false = service business. */
  nicheFit?: boolean;
  /** Browser scan finished. false/undefined-as-false: pixels/trust below are unknown, not "absent". */
  scanned?: boolean;
  shop: string | null; // "Shopify" | "WooCommerce" | "Online store" | null
  products: number | null;
  trust: Trust;
  pixels: string[]; // ad pixels fired on the site (meta, google_ads, tiktok, ...)
  analytics: string[]; // ga4, gtm, ...
  socials: Record<string, string>; // instagram, facebook, tiktok, ...
  email: string | null; // best business email
  emailMxOk: boolean | null;
  phone: string | null;
  founder: string | null;
  status: MetaStatus;
  adCount: number | null;
};

export type ScorePart = { key: "quality" | "website" | "opportunity" | "growth" | "contact"; label: string; max: number; points: number; why: string[] };
export type MetaScore = { fit: boolean; reason: string | null; total: number; priority: Priority; parts: ScorePart[] };

/** Businesses that sell the same service (agencies) are not clients. */
const AGENCY_RE = /\b(marketing|advertis|agency|digital media|seo|social media management|web design|ppc|media buying)\b/i;

export function priorityOf(total: number): Priority {
  return total >= 80 ? "high" : total >= 60 ? "medium" : "low";
}

/**
 * Score out of 100 with the five weights: business quality 20, website & products 20, Meta Ads opportunity 25,
 * growth potential 20, contact info 15. Every point has a reason the UI can show.
 * Not a fit (fit=false): no working website, a chain, or an agency.
 */
export function metaScore(f: MetaFacts): MetaScore {
  const part = (key: ScorePart["key"], label: string, max: number) => ({ key, label, max, points: 0, why: [] as string[] });
  const quality = part("quality", "Business quality", 20);
  const website = part("website", "Website & products", 20);
  const opp = part("opportunity", "Meta Ads opportunity", 25);
  const growth = part("growth", "Growth potential", 20);
  const contact = part("contact", "Contact info", 15);
  const add = (p: ScorePart, n: number, why: string) => { p.points += n; p.why.push(`+${n} ${why}`); };
  const parts = [quality, website, opp, growth, contact];
  const done = (fit: boolean, reason: string | null): MetaScore => {
    for (const p of parts) p.points = Math.min(p.max, p.points);
    const total = fit ? parts.reduce((t, p) => t + p.points, 0) : 0;
    return { fit, reason, total, priority: priorityOf(total), parts };
  };

  if (f.nicheFit === false) return done(false, "Not a product brand (search a Meta niche: jewellery, fashion...)");
  if (!f.reachable) return done(false, "Website does not open");
  if (f.isChain) return done(false, "Chain / big retailer");
  if (AGENCY_RE.test(`${f.name} ${f.category ?? ""}`)) return done(false, "Looks like an agency (same services)");

  const t = f.trust;
  // Business quality: a real, trustworthy shop.
  add(quality, 6, "website works");
  if (f.https) add(quality, 2, "secure (https)");
  if (t.reviews) add(quality, 4, "shows customer reviews");
  if (t.returns) add(quality, 3, "has a returns policy");
  if (t.shipping) add(quality, 2, "has shipping info");
  if (t.about) add(quality, 3, "has an about page");

  // Website & product potential.
  if (f.shop) add(website, 8, `online store (${f.shop})`);
  const n = f.products ?? 0;
  if (n >= 12) add(website, 6, `${n}+ products on the homepage`);
  else if (n >= 3) add(website, 3, `${n} products on the homepage`);
  if (f.hasViewport) add(website, 3, "mobile-friendly layout");
  if (f.performance != null && f.performance >= 50) add(website, 3, `page speed ${f.performance}/100`);
  else if (f.performance == null && f.hasViewport) add(website, 1, "speed not measured");

  // Meta Ads opportunity: what we can offer.
  const metaPixel = f.pixels.includes("meta");
  const otherPixels = f.pixels.filter((p) => p !== "meta");
  if (f.status === "none") {
    add(opp, 16, "no active Meta ads found (room to start)");
    if (f.shop) add(opp, 5, "store ready for ads traffic");
    if (f.socials.instagram || f.socials.facebook) add(opp, 4, "has Instagram/Facebook to build on");
  } else if (f.status === "active") {
    add(opp, 14, "already spends on Meta ads (audit can help)");
    if (!metaPixel) add(opp, 7, "no Meta Pixel fired on the website (tracking gap)");
    if ((f.adCount ?? 0) >= 1 && (f.adCount ?? 0) <= 3) add(opp, 4, "few active creatives (room to test more)");
    else if ((f.adCount ?? 0) > 3) add(opp, 2, "several creatives to review");
  } else {
    add(opp, 8, "not checked in the Meta Ad Library yet");
    if (f.socials.facebook || f.socials.instagram) add(opp, 4, "Facebook/Instagram page found");
    if (f.shop && !metaPixel) add(opp, 3, "store without a Meta Pixel");
  }

  // Growth potential: an audience and existing marketing spend.
  if (f.socials.instagram) add(growth, 5, "Instagram");
  if (f.socials.facebook) add(growth, 4, "Facebook page");
  if (f.socials.tiktok || f.socials.pinterest || f.socials.youtube) add(growth, 3, "other social channels");
  if (f.analytics.length) add(growth, 3, "uses analytics");
  if (otherPixels.length || metaPixel) add(growth, 3, "has ad tracking installed (has an ads budget)");
  if (t.offer) add(growth, 2, "runs offers/discounts");

  // Contact information.
  if (f.email) add(contact, f.emailMxOk === false ? 3 : 8, f.emailMxOk === false ? "email (domain may not accept mail)" : "business email");
  if (f.phone) add(contact, 3, "phone");
  if (t.contactUrl) add(contact, 2, "contact page");
  if (f.founder) add(contact, 2, "decision maker known");

  return done(true, null);
}

/** Facts and opportunities, kept apart so the UI and sheet "clearly distinguish verified facts from recommendations". */
export function observations(f: MetaFacts): { website: string[]; opportunities: string[] } {
  const website: string[] = [];
  const opportunities: string[] = [];
  const t = f.trust;
  if (f.scanned === false) {
    website.push("Website not scanned yet: run the scan before relying on these notes.");
    return { website, opportunities: ["Scan the website, then check the Meta Ad Library."] };
  }
  if (f.shop) website.push(`Online store (${f.shop})${f.products ? ` with ${f.products}+ products on the homepage` : ""}.`);
  website.push(f.pixels.includes("meta") ? "Meta Pixel fires on the website." : "No Meta Pixel fired when we loaded the homepage.");
  if (f.analytics.length) website.push(`Analytics: ${f.analytics.join(", ").toUpperCase()}.`);
  if (f.hasViewport === false) website.push("Not set up for mobile (no viewport tag).");
  if (f.performance != null) website.push(`Mobile page speed ${f.performance}/100 (Lighthouse).`);
  if (!t.reviews) website.push("No customer reviews visible on the homepage.");
  if (!t.returns) website.push("No returns/refund policy link found.");
  if (t.offer) website.push("Promotes an offer or discount.");

  if (f.status === "active") {
    if (!f.pixels.includes("meta")) opportunities.push("Install Meta Pixel + Conversions API so ad sales are tracked.");
    opportunities.push("Creative testing: new hooks/formats against current ads.");
    opportunities.push("Retargeting for site visitors and cart abandoners.");
  } else {
    opportunities.push(f.socials.instagram ? "Turn Instagram followers into buyers with ads to the store." : "Reach new buyers with Facebook/Instagram prospecting ads.");
    if (!f.pixels.includes("meta")) opportunities.push("Set up Meta Pixel + Conversions API before launching.");
    opportunities.push("Retargeting and lookalike audiences from site visitors.");
  }
  if (f.performance != null && f.performance < 50) opportunities.push("Faster mobile pages so paid clicks don't bounce.");
  if (!t.reviews) opportunities.push("Add reviews/social proof to landing pages.");
  return { website, opportunities: opportunities.slice(0, 4) };
}

export type MetaSender = { name: string; title: string; website: string; portfolio: string; proof: string[] };

/**
 * Email per category. A: free Meta Ads audit. B: free Meta Ads growth strategy. C: none (check the Ad Library first).
 * One genuine observation is included; proof lines come only from the sender's own settings.
 */
export function metaEmail(f: MetaFacts, s: MetaSender, firstName: string | null): { subject: string; body: string } | null {
  const cat = categoryOf(f.status);
  if (cat === "C") return null;
  const hi = firstName ? `Hi ${firstName},` : `Hi ${f.name} team,`;
  const sign = [s.name || "[Your name]", s.title, s.portfolio || s.website].filter(Boolean).join("\n");
  const proof = s.proof.length ? `\n\nA bit about me: ${s.proof.slice(0, 2).join("; ")}.` : "";
  const productWord = productWordOf(f.category);

  if (cat === "A") {
    const note = !f.pixels.includes("meta")
      ? "One thing stood out: I didn't see the Meta Pixel fire when I loaded your homepage, so some ad sales may not be tracked."
      : f.adCount && f.adCount <= 3
        ? `You have ${f.adCount === 1 ? "one active ad" : `${f.adCount} active ads`} right now, so there's room to test a few more creative angles.`
        : "I had a look at your active creatives and noticed a few things that could be tested to improve results.";
    return {
      subject: "A few opportunities I noticed in your Meta Ads",
      body: `${hi}

I came across ${f.name} and noticed you're currently running Facebook and Instagram ads.

${note}

I work with brands on Meta Ads management, campaign optimisation, creative testing and scaling.${proof}

I'd be happy to put together a free Meta Ads audit with a few opportunities specific to ${f.name}. Would you be open to receiving it?

Best regards,
${sign}`,
    };
  }

  const seen = f.shop && f.products
    ? `Your ${productWord} store looks well set up, with a good range of products on the homepage.`
    : f.socials.instagram
      ? "You already have an Instagram presence, which is a good base for ads."
      : productWord === "products" ? "I liked what I saw." : `I like what you're doing with your ${productWord}.`;
  return {
    subject: `Growth opportunity for ${f.name}`,
    body: `${hi}

I recently came across ${f.name} and explored your website. ${seen}

I think your products could reach a wider audience through Facebook and Instagram ads. I couldn't find any currently active ads for your brand in the Meta Ads Library during my research.${proof}

I'd love to put together a free Meta Ads growth strategy for you, including audience targeting, campaign structure and creative ideas. Would you be interested in seeing a few ideas?

Best regards,
${sign}`,
  };
}

/** Readable product word for emails from a raw listing category (e.g. "jewelry_store" -> "jewellery"). */
export function productWordOf(category: string | null): string {
  const c = (category ?? "").toLowerCase();
  const map: [RegExp, string][] = [
    [/jewel/, "jewellery"], [/cosmetic|beauty|skin|perfum/, "beauty products"], [/cloth|fashion|boutique|apparel|shoe/, "clothing"],
    [/furniture|interior|decor|home/, "furniture"], [/supplement|health|organic|wellness|nutrition/, "wellness products"], [/gift/, "gifts"],
  ];
  return map.find(([re]) => re.test(c))?.[1] ?? "products";
}

/** Meta Ad Library search. With a confirmed Page URL we still search by name (the library has no page-URL search). */
export function metaLibraryUrl(name: string, countryCode: string | null): string {
  const cc = (countryCode ?? "ALL").toUpperCase();
  return `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${cc}&q=${encodeURIComponent(name)}&search_type=keyword_unordered`;
}

export function recommendedOffer(cat: MetaCategory): string {
  return cat === "A" ? "Free Meta Ads Audit" : cat === "B" ? "Free Meta Ads Growth Strategy" : "Check Ad Library first";
}

/** The 24 lead-sheet columns, in order. */
export const SHEET_COLUMNS = [
  "Lead ID", "Business Name", "Website", "Country", "Industry", "Founder / Decision Maker", "Business Email", "LinkedIn URL",
  "Instagram URL", "Facebook Page URL", "Meta Ads Library URL", "Meta Ads Status", "Number of Active Ads", "Creative Observations",
  "Website Observations", "Identified Opportunities", "Recommended Offer", "Lead Score", "Priority", "Personalised Email Subject",
  "Personalised Email Body", "Outreach Status", "Follow-up Date", "Notes",
] as const;

export const SHEET_STATUS: Record<MetaCategory, string> = { A: "Active", B: "No Active Ads Found", C: "Research Incomplete" };
