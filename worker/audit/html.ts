import * as cheerio from "cheerio";

/** Facts read from a page's HTML. Pure parsing, no network. */
export type PageFacts = {
  title: string | null;
  metaDescription: string | null;
  h1Count: number;
  hasViewport: boolean;
  lang: string | null;
  copyrightYear: number | null;
  visibleText: string;
  legacyHtml: string[];
  hasContactForm: boolean;
  hasTelLink: boolean;
  socials: string[];
  emails: string[];
  phones: string[];
  whatsapp: string[];
  /** Same-page or relative links with their text, used to find contact/about pages. */
  links: { href: string; text: string }[];
  parked: boolean;
  metaRefreshUrl: string | null;
};

const SOCIAL_RE = /^https?:\/\/(?:[a-z0-9-]+\.)?(facebook\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|youtube\.com|tiktok\.com|yelp\.[a-z.]+|pinterest\.com|nextdoor\.com)\//i;
const SOCIAL_SKIP = /\/(?:sharer|share|intent|plugins|dialog|tr\?|login)/i;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi;
const EMAIL_JUNK = /\.(?:png|jpe?g|gif|svg|webp|css|js)$|@(?:example|domain|email|sentry|wixpress|sentry-next)\.|^(?:name|your|user|info@example)/i;

const PARKED_RE = /\b(this domain (?:is|may be) for sale|buy this domain|domain (?:is )?parked|parked (?:free|domain)|website (?:is )?coming soon|site (?:is )?under construction|under construction|coming soon|account (?:has been )?suspended|default web site page|apache2? (?:ubuntu )?default page|welcome to nginx|index of \/|future home of)\b/i;

export function parsePage(html: string, now = new Date()): PageFacts {
  const $ = cheerio.load(html);

  const title = $("head > title").first().text().replace(/\s+/g, " ").trim() || null;
  const metaDescription = ($('meta[name="description" i]').attr("content") ?? "").trim() || null;
  const hasViewport = $('meta[name="viewport" i]').length > 0;
  const lang = $("html").attr("lang")?.trim() || null;
  const h1Count = $("h1").length;

  const refresh = $('meta[http-equiv="refresh" i]').attr("content") ?? "";
  // Both "0;url=/next" and "0;/next" forms are used in the wild.
  const metaRefreshUrl = refresh.match(/^\s*\d*\s*;\s*(?:url\s*=\s*)?['"]?([^'"\s;]+)/i)?.[1] ?? null;

  // Links and contacts (read before stripping scripts)
  const socials = new Set<string>();
  const emails = new Set<string>();
  const phones = new Set<string>();
  const whatsapp = new Set<string>();
  const internalLinks: { href: string; text: string }[] = [];
  let hasTelLink = false;
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") ?? "").trim();
    const wa = href.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?(?:[^"']*&)?phone=|whatsapp:\/\/send\?phone=)\+?(\d{7,15})/i);
    if (wa) {
      whatsapp.add(`+${wa[1]}`);
      hasTelLink = true;
    } else if (/^tel:/i.test(href)) {
      hasTelLink = true;
      const p = decodeURIComponent(href.slice(4)).trim();
      if (p.replace(/\D/g, "").length >= 7) phones.add(p);
    } else if (/^mailto:/i.test(href)) {
      const e = decodeURIComponent(href.slice(7)).split("?")[0].trim().toLowerCase();
      if (e && !EMAIL_JUNK.test(e)) emails.add(e);
    } else if (SOCIAL_RE.test(href) && !SOCIAL_SKIP.test(href)) {
      socials.add(href.split("?")[0]);
    } else if (!/^(?:javascript|data|#)/i.test(href)) {
      internalLinks.push({ href, text: $(el).text().replace(/\s+/g, " ").trim().slice(0, 60) });
    }
  });

  const hasContactForm = $("form").toArray().some((f) => $(f).find('input[type="email" i], textarea').length > 0)
    || /(?:hsforms|jotform|typeform|wpforms|gravityforms|formspree|wufoo|contact-form-7)/i.test(html);

  // Legacy markup
  const legacy: string[] = [];
  if ($("frameset, frame").length) legacy.push("frames");
  if ($("font, center, marquee, blink").length) legacy.push("old HTML tags");
  if (/\.swf\b|application\/x-shockwave-flash/i.test(html)) legacy.push("Flash");
  if ($("table[width], td[bgcolor], body[bgcolor]").length >= 3) legacy.push("table layout");
  const generator = $('meta[name="generator" i]').attr("content") ?? "";
  if (/FrontPage|MSHTML|Microsoft Word|iWeb|Dreamweaver|NetObjects|Adobe GoLive/i.test(generator + " " + ($('meta[name="progid" i]').attr("content") ?? ""))) {
    legacy.push(`made with ${generator.match(/FrontPage|MSHTML|Microsoft Word|iWeb|Dreamweaver|NetObjects|Adobe GoLive/i)?.[0] ?? "an old editor"}`);
  }

  // Visible text
  $("script, style, noscript, template, svg, iframe").remove();
  const visibleText = $("body").text().replace(/\s+/g, " ").trim();

  for (const m of visibleText.match(EMAIL_RE) ?? []) {
    const e = m.toLowerCase();
    if (!EMAIL_JUNK.test(e)) emails.add(e);
  }

  // Copyright year: the latest plausible year near a © / "copyright".
  let copyrightYear: number | null = null;
  const year = now.getFullYear();
  for (const m of visibleText.matchAll(/(?:©|&copy;|\(c\)|copyright)\s*(?:[^0-9]{0,40}?)((?:19|20)\d{2})(?:\s*[-–—]\s*((?:19|20)\d{2}))?/gi)) {
    const y = Math.max(Number(m[1]), m[2] ? Number(m[2]) : 0);
    if (y >= 1995 && y <= year && (copyrightYear == null || y > copyrightYear)) copyrightYear = y;
  }

  const parked = visibleText.length < 1500 && (PARKED_RE.test(visibleText) || PARKED_RE.test(title ?? ""));

  return {
    title,
    metaDescription,
    h1Count,
    hasViewport,
    lang,
    copyrightYear,
    visibleText,
    legacyHtml: legacy,
    hasContactForm,
    hasTelLink,
    socials: [...socials].slice(0, 20),
    whatsapp: [...whatsapp].slice(0, 5),
    links: internalLinks.slice(0, 300),
    emails: [...emails].slice(0, 10),
    phones: [...phones].slice(0, 10),
    parked,
    metaRefreshUrl,
  };
}
