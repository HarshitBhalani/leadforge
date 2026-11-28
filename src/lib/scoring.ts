/**
 * Lead scoring. Scores are OPPORTUNITY scores, 0-100: higher = the business needs our help more.
 *  - website_score: how much they need a new / fixed website
 *  - marketing_score: how much they need marketing (tracking, ads, SEO, social). Only for working sites.
 * Every point comes from a named issue, so the UI can always explain a score.
 */

export type IssueArea = "website" | "marketing";
export type Severity = "high" | "medium" | "low";
export type Issue = { code: string; area: IssueArea; severity: Severity; label: string; points: number };

export type TechItem = { name: string; category: string; version?: string | null };

export type Reachability = "ok" | "down" | "dns_error" | "timeout" | "ssl_error" | "blocked" | "parked" | "invalid_url";

export type AuditFacts = {
  reachability: Reachability | null;
  https: boolean | null;
  sslOk: boolean | null;
  responseMs: number | null;
  finalUrl: string | null;
  title: string | null;
  metaDescription: string | null;
  h1Count: number | null;
  hasViewport: boolean | null;
  copyrightYear: number | null;
  visibleTextChars: number | null;
  legacyHtml: string[];
  hasBooking: boolean | null;
  hasContactForm: boolean | null;
  hasTelLink: boolean | null;
  siteSocials: string[];
  tech: TechItem[];
  lighthouse: { performance: number; accessibility: number; bestPractices: number; seo: number } | null;
};

export type ScoreInput = {
  websiteStatus: "none" | "social_only" | "has_site";
  isChain: boolean;
  dataSocials: string[];
  bookingNiche: boolean;
  audit: AuditFacts | null;
  now?: Date;
};

export type ScoreResult = { issues: Issue[]; websiteScore: number | null; marketingScore: number | null };

/** Free subdomains of site builders: a clear sign of a DIY or placeholder site. */
const FREE_SUBDOMAINS = [
  "wixsite.com", "weebly.com", "godaddysites.com", "business.site", "wordpress.com", "blogspot.com",
  "square.site", "webnode.com", "jimdosite.com", "site123.me", "carrd.co", "squarespace.com", "webflow.io",
  "mystrikingly.com", "yolasite.com", "ueniweb.com",
];
const DIY_BUILDERS = new Set(["Wix", "Weebly", "GoDaddy Website Builder", "Squarespace", "Jimdo", "Site123", "Strikingly"]);
const ANALYTICS = new Set(["Google Analytics", "Google Tag Manager", "Microsoft Clarity", "Hotjar", "Matomo", "Plausible", "HubSpot"]);
const AD_PIXELS = new Set(["Meta Pixel", "Google Ads", "TikTok Pixel", "LinkedIn Insight", "Microsoft Ads (UET)"]);
const GENERIC_TITLES = /^(home|homepage|index|welcome|untitled|new page|my site|my website)$/i;

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const cap = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function computeScores(input: ScoreInput): ScoreResult {
  const issues: Issue[] = [];
  const add = (code: string, area: IssueArea, severity: Severity, label: string, points: number) =>
    issues.push({ code, area, severity, label, points });
  const a = input.audit;
  const year = (input.now ?? new Date()).getFullYear();
  const sum = (area: IssueArea) => issues.filter((i) => i.area === area).reduce((t, i) => t + i.points, 0);
  const done = (websiteScore: number | null, marketingScore: number | null): ScoreResult => {
    issues.sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity] || y.points - x.points);
    // Chains have head-office marketing teams: rarely our clients.
    if (input.isChain) {
      add("chain", "website", "low", "Part of a chain (several branches) - usually managed by head office", 0);
      websiteScore = websiteScore == null ? null : Math.min(websiteScore, 20);
      marketingScore = marketingScore == null ? null : Math.min(marketingScore, 20);
    }
    return { issues, websiteScore, marketingScore };
  };

  // --- No website at all -------------------------------------------------------------------------
  if (input.websiteStatus === "none") {
    add("no_website", "website", "high", "No website found", 95);
    return done(95, null);
  }
  if (input.websiteStatus === "social_only") {
    add("social_only", "website", "high", "Only a social media page, no real website", 85);
    return done(85, null);
  }

  // --- Has a website: depends on the audit ------------------------------------------------------
  if (!a || !a.reachability) return done(null, null); // audit not finished yet

  switch (a.reachability) {
    case "dns_error":
      add("site_dns", "website", "high", "Website domain does not resolve (site is gone)", 90);
      return done(90, null);
    case "down":
      add("site_down", "website", "high", "Website is down or returns errors", 90);
      return done(90, null);
    case "timeout":
      add("site_timeout", "website", "high", "Website does not respond (timed out)", 80);
      return done(80, null);
    case "parked":
      add("site_parked", "website", "high", "Domain is parked / placeholder / 'coming soon'", 90);
      return done(90, null);
    case "invalid_url":
      add("site_invalid", "website", "high", "Listed website address is invalid", 85);
      return done(85, null);
    case "blocked":
      add("site_blocked", "website", "low", "Website blocked our check (bot protection) - verify manually", 0);
      return done(null, null);
  }

  // ssl_error with a working http fallback ends up here as "ok" + sslOk=false, or as ssl_error with no fallback.
  if (a.reachability === "ssl_error") {
    add("ssl_invalid", "website", "high", "SSL certificate error - browsers show 'Not secure' warning", 60);
    return done(cap(sum("website")), null);
  }

  // Website issues
  if (a.sslOk === false) add("ssl_invalid", "website", "high", "SSL certificate error - browsers show a security warning", 25);
  else if (a.https === false) add("no_https", "website", "high", "No HTTPS - browsers mark the site 'Not secure'", 20);

  if (a.hasViewport === false) add("not_mobile", "website", "high", "Not mobile-friendly (no responsive viewport)", 25);

  const lh = a.lighthouse;
  if (lh) {
    if (lh.performance < 0.5) add("slow_mobile", "website", "high", `Very slow on mobile (speed score ${Math.round(lh.performance * 100)}/100)`, 20);
    else if (lh.performance < 0.7) add("meh_mobile", "website", "low", `Slow on mobile (speed score ${Math.round(lh.performance * 100)}/100)`, 8);
    if (lh.accessibility < 0.7) add("poor_a11y", "website", "low", `Poor accessibility (${Math.round(lh.accessibility * 100)}/100)`, 5);
  } else if (a.responseMs != null && a.responseMs > 4000) {
    add("slow_server", "website", "medium", `Slow server response (${(a.responseMs / 1000).toFixed(1)} s)`, 10);
  }

  if (a.copyrightYear != null && a.copyrightYear <= year - 3) {
    add("old_copyright", "website", "medium", `Footer says © ${a.copyrightYear} - site likely not updated in years`, 15);
  }
  if (a.legacyHtml.length) {
    add("legacy_html", "website", "medium", `Outdated web technology (${a.legacyHtml.join(", ")})`, 15);
  }
  const jq = a.tech.find((t) => t.name === "jQuery" && t.version);
  if (jq && Number(jq.version!.split(".")[0]) < 3) add("old_jquery", "website", "low", `Old jQuery ${jq.version} (2016 or older)`, 8);

  const host = hostOf(a.finalUrl);
  if (host && FREE_SUBDOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) {
    add("free_subdomain", "website", "high", `Uses a free builder address (${host})`, 20);
  } else {
    const diy = a.tech.find((t) => DIY_BUILDERS.has(t.name));
    if (diy) add("diy_builder", "website", "low", `Built with ${diy.name} (DIY builder, limited SEO and design)`, 5);
  }

  if (a.visibleTextChars != null && a.visibleTextChars < 300) {
    add("thin_page", "website", "medium", "Home page has almost no content", 15);
  }
  if (input.bookingNiche && a.hasBooking === false) {
    add("no_booking", "website", "medium", "No online booking - customers must call", 10);
  }
  if (a.hasContactForm === false && a.hasTelLink === false) {
    add("no_cta", "website", "medium", "No contact form or tap-to-call button", 8);
  }

  // Marketing issues
  const names = new Set(a.tech.map((t) => t.name));
  if (![...ANALYTICS].some((n) => names.has(n))) add("no_analytics", "marketing", "high", "No visitor analytics installed (Google Analytics etc.)", 20);
  // Pixels are often loaded through Google Tag Manager, invisible in the HTML: only flag when GTM is absent.
  if (![...AD_PIXELS].some((n) => names.has(n)) && !names.has("Google Tag Manager")) {
    add("no_pixel", "marketing", "medium", "No ad tracking pixel (Meta / Google Ads) - not running trackable ads", 15);
  }

  const title = a.title?.trim() ?? "";
  if (!title) add("no_title", "marketing", "medium", "Page has no title (bad for Google)", 10);
  else if (title.length < 10 || GENERIC_TITLES.test(title)) add("weak_title", "marketing", "medium", `Weak page title: "${title}"`, 8);
  if (!a.metaDescription?.trim()) add("no_meta_desc", "marketing", "medium", "No meta description (Google shows random text)", 10);
  if (a.h1Count === 0) add("no_h1", "marketing", "low", "No main heading (H1)", 5);
  if (lh && lh.seo < 0.8) add("poor_seo", "marketing", "medium", `Low Google SEO score (${Math.round(lh.seo * 100)}/100)`, 10);
  if (a.siteSocials.length === 0 && input.dataSocials.length === 0) {
    add("no_social", "marketing", "medium", "No social media profiles linked", 15);
  }

  return done(cap(sum("website")), cap(sum("marketing")));
}

/** Label + colour bucket for a score. */
export function scoreBand(score: number | null): { label: string; tone: "red" | "amber" | "gray" } {
  if (score == null) return { label: "Unknown", tone: "gray" };
  if (score >= 70) return { label: "Hot", tone: "red" };
  if (score >= 40) return { label: "Warm", tone: "amber" };
  return { label: "Low", tone: "gray" };
}

/** Score threshold for a business to appear in the Website / Marketing lead tabs. */
export const LEAD_THRESHOLD = 40;
