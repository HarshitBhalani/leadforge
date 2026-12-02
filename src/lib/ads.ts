/**
 * Ads & social intelligence. Ad pixels come from a real-browser visit of the business website (requests it makes);
 * ads seen in public ad libraries and the last social post are confirmed by a person.
 */

export const AD_PLATFORMS = ["meta", "google_ads", "tiktok", "snapchat", "linkedin", "pinterest", "microsoft"] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];

export const AD_LABEL: Record<AdPlatform, string> = {
  meta: "Meta (Facebook/Instagram)", google_ads: "Google Ads", tiktok: "TikTok", snapchat: "Snapchat",
  linkedin: "LinkedIn", pinterest: "Pinterest", microsoft: "Microsoft (Bing)",
};

/** Request URL patterns that mean an ad pixel / conversion tag fired on the page. */
const PIXEL_RULES: [AdPlatform, RegExp][] = [
  ["meta", /connect\.facebook\.net\/[^/]+\/fbevents\.js|facebook\.com\/tr[/?]/i],
  ["google_ads", /googleadservices\.com\/pagead|googleads\.g\.doubleclick\.net\/pagead|google\.com\/pagead\/(1p-)?(conversion|user-list)|googletagmanager\.com\/gtag\/js\?id=AW-|[?&]id=AW-\d/i],
  ["tiktok", /analytics\.tiktok\.com/i],
  ["snapchat", /sc-static\.net\/scevent|tr\.snapchat\.com/i],
  ["linkedin", /snap\.licdn\.com|px\.ads\.linkedin\.com/i],
  ["pinterest", /s\.pinimg\.com\/ct\/|ct\.pinterest\.com/i],
  ["microsoft", /bat\.bing\.com/i],
];
const ANALYTICS_RULES: [string, RegExp][] = [
  ["ga4", /google-analytics\.com\/(g\/collect|analytics\.js)|googletagmanager\.com\/gtag\/js\?id=G-/i],
  ["gtm", /googletagmanager\.com\/gtm\.js/i],
  ["clarity", /clarity\.ms/i],
  ["hotjar", /hotjar\.com/i],
];

export function classifyRequests(urls: string[]): { pixels: AdPlatform[]; analytics: string[] } {
  const pixels = new Set<AdPlatform>();
  const analytics = new Set<string>();
  for (const u of urls) {
    for (const [p, re] of PIXEL_RULES) if (re.test(u)) pixels.add(p);
    for (const [a, re] of ANALYTICS_RULES) if (re.test(u)) analytics.add(a);
  }
  return { pixels: AD_PLATFORMS.filter((p) => pixels.has(p)), analytics: [...analytics] };
}

export const SOCIAL_NETWORKS = ["instagram", "facebook", "tiktok", "linkedin", "youtube", "x", "snapchat", "pinterest"] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

const SOCIAL_HOST: [SocialNetwork, RegExp][] = [
  ["instagram", /(^|\.)instagram\.com$/i], ["facebook", /(^|\.)(facebook\.com|fb\.com)$/i], ["tiktok", /(^|\.)tiktok\.com$/i],
  ["linkedin", /(^|\.)linkedin\.com$/i], ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/i], ["x", /(^|\.)(twitter\.com|x\.com)$/i],
  ["snapchat", /(^|\.)snapchat\.com$/i], ["pinterest", /(^|\.)pinterest\.[a-z.]+$/i],
];
const SOCIAL_SKIP = /\/(sharer|share|intent|plugins|dialog|tr|login|embed|watch\?|hashtag|explore|p\/|reel\/|status\/)/i;

/** Keep one profile link per network (skips share buttons, single posts, embeds). */
export function pickSocials(urls: string[]): Partial<Record<SocialNetwork, string>> {
  const out: Partial<Record<SocialNetwork, string>> = {};
  for (const raw of urls) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || SOCIAL_SKIP.test(u.pathname + u.search)) continue;
    const net = SOCIAL_HOST.find(([, re]) => re.test(u.hostname))?.[0];
    if (!net || out[net]) continue;
    if (u.pathname.replace(/\//g, "").length < 2) continue; // bare domain, not a profile
    out[net] = `${u.origin}${u.pathname}`.replace(/\/$/, "");
  }
  return out;
}

export type AdsInsight = {
  label: "sell_online" | "improve_ads" | "start_ads" | null;
  running: AdPlatform[]; // pixels found or confirmed in ad libraries
  activeSocial: boolean;
  pitch: string | null;
};

export const INSIGHT_LABEL: Record<NonNullable<AdsInsight["label"]>, string> = {
  sell_online: "Sell online", improve_ads: "Improve ads", start_ads: "Start ads",
};

/**
 * Decide the opportunity. "Active on social" = has social profiles, and (if someone checked) posted in the last 30 days.
 * Pixels show tracking is installed (ads likely); ad-library confirmation is the proof.
 */
export function adsInsight(i: {
  pixels: AdPlatform[]; confirmed: string[]; socials: string[]; shop: string | null; hasSite: boolean;
  lastPost: string | null; websiteScore: number | null; marketingScore: number | null; name: string;
}): AdsInsight {
  const running = AD_PLATFORMS.filter((p) => i.pixels.includes(p) || i.confirmed.includes(p));
  const recent = i.lastPost ? Date.now() - Date.parse(i.lastPost) < 30 * 86_400_000 : null;
  const activeSocial = i.socials.length > 0 && recent !== false;
  const weak = (i.websiteScore ?? 0) >= 40 || (i.marketingScore ?? 0) >= 40;

  if (running.length && (weak || !i.shop)) {
    return { label: "improve_ads", running, activeSocial, pitch: `${i.name} already runs ${running.map((p) => AD_LABEL[p].split(" ")[0]).join(", ")} ads. Offer to turn that spend into more orders: better landing page, tracking and retargeting.` };
  }
  if (activeSocial && !i.shop) {
    return { label: "sell_online", running, activeSocial, pitch: `${i.name} is active on social media but has no online store. Offer a simple shop/booking site so followers can buy or book directly.` };
  }
  if (activeSocial && running.length === 0) {
    return { label: "start_ads", running, activeSocial, pitch: `${i.name} has an audience on social media but no ads tracking. Offer to start small, measurable ads to reach new customers.` };
  }
  return { label: null, running, activeSocial, pitch: null };
}

/** Public ad libraries and transparency pages to confirm ads by hand (no scraping). */
export function adLibraryLinks(name: string, countryCode: string | null, domain: string | null): { label: string; url: string }[] {
  const q = encodeURIComponent(name);
  const cc = (countryCode ?? "ALL").toUpperCase();
  const links = [
    { label: "Meta Ad Library", url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${cc === "ALL" ? "ALL" : cc}&q=${q}&search_type=keyword_unordered` },
    { label: "TikTok Ad Library", url: `https://library.tiktok.com/ads?region=all&adv_name=${q}` },
    { label: "LinkedIn Ad Library", url: `https://www.linkedin.com/ad-library/search?accountOwner=${q}` },
  ];
  links.splice(1, 0, domain
    ? { label: "Google Ads Transparency", url: `https://adstransparency.google.com/?region=anywhere&domain=${encodeURIComponent(domain)}` }
    : { label: "Google Ads Transparency", url: `https://adstransparency.google.com/?region=anywhere` });
  return links;
}
