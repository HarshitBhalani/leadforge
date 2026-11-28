import type { TechItem } from "../../src/lib/scoring";

/**
 * Focused technology fingerprints: the ~70 tools that matter for a sales pitch
 * (site builders, analytics, ad pixels, chat, booking, payments, outdated libraries).
 * Matched against the raw HTML, script/link URLs, meta generator, response headers and cookie names.
 */
type Sig = {
  name: string;
  category: "cms" | "builder" | "ecommerce" | "analytics" | "tag_manager" | "ads" | "chat" | "booking" | "payments" | "reviews" | "email" | "library" | "framework";
  html?: RegExp;
  generator?: RegExp; // version in capture group 1 if present
  header?: [string, RegExp];
  cookie?: RegExp;
  version?: RegExp; // version from html
};

const SIGS: Sig[] = [
  // CMS / builders
  { name: "WordPress", category: "cms", html: /\/wp-(?:content|includes)\//i, generator: /WordPress\s*([\d.]+)?/i },
  { name: "Elementor", category: "builder", html: /elementor(?:-frontend|\/assets|-kit)/i },
  { name: "Divi", category: "builder", html: /\/themes\/Divi\/|et_pb_section/ },
  { name: "Wix", category: "builder", html: /static\.wixstatic\.com|static\.parastorage\.com/i, header: ["x-wix-request-id", /./], generator: /Wix\.com/i },
  { name: "Squarespace", category: "builder", html: /static1\.squarespace\.com|squarespace-cdn\.com/i, generator: /Squarespace/i },
  { name: "Weebly", category: "builder", html: /editmysite\.com|weebly\.com\/weebly/i },
  { name: "GoDaddy Website Builder", category: "builder", html: /img1\.wsimg\.com\/(?:isteam|blobby)|websites\.godaddy\.com/i, generator: /Starfield|Go Daddy Website Builder/i },
  { name: "Webflow", category: "builder", html: /data-wf-page=|assets\.website-files\.com|cdn\.prod\.website-files\.com/i, generator: /Webflow/i },
  { name: "Duda", category: "builder", html: /dudaone|multiscreensite\.com|irp\.cdn-website\.com/i },
  { name: "Framer", category: "builder", html: /framerusercontent\.com|framer\.com\/m\//i, generator: /Framer/i },
  { name: "Jimdo", category: "builder", html: /jimdo(?:cdn)?\.com/i },
  { name: "Strikingly", category: "builder", html: /strikingly\.com|strikinglycdn/i },
  { name: "Site123", category: "builder", html: /site123\.(?:me|com)|cdn-cms\.f-static/i },
  { name: "Joomla", category: "cms", html: /\/media\/jui\/|\/components\/com_/i, generator: /Joomla!?\s*([\d.]+)?/i },
  { name: "Drupal", category: "cms", html: /Drupal\.settings|\/sites\/(?:default|all)\/(?:files|modules|themes)\//, generator: /Drupal\s*([\d.]+)?/i },
  { name: "HubSpot CMS", category: "cms", html: /\.hubspotusercontent|hs-sites\.com|cdn2\.hubspot\.net\/hub/i, generator: /HubSpot/i },
  { name: "Shopify", category: "ecommerce", html: /cdn\.shopify\.com|Shopify\.theme/i, header: ["x-shopid", /./] },
  { name: "WooCommerce", category: "ecommerce", html: /woocommerce/i },
  { name: "BigCommerce", category: "ecommerce", html: /cdn\d*\.bigcommerce\.com/i },
  { name: "ProSites (dental)", category: "builder", html: /prosites\.com|prositescdn/i },
  { name: "Officite (dental)", category: "builder", html: /officite\.com/i },
  { name: "Next.js", category: "framework", html: /\/_next\/static\/|__NEXT_DATA__/ },
  { name: "Gatsby", category: "framework", html: /___gatsby/ },

  // Analytics / tag managers
  { name: "Google Analytics", category: "analytics", html: /googletagmanager\.com\/gtag\/js\?id=G-|google-analytics\.com\/(?:analytics|ga)\.js|gtag\(\s*['"]config['"]\s*,\s*['"](?:G|UA)-|['"]UA-\d{4,}-\d+['"]/i },
  { name: "Google Tag Manager", category: "tag_manager", html: /googletagmanager\.com\/gtm\.js|['"]GTM-[A-Z0-9]{4,}['"]/i },
  { name: "Microsoft Clarity", category: "analytics", html: /clarity\.ms\/tag/i },
  { name: "Hotjar", category: "analytics", html: /static\.hotjar\.com|hotjar\.com\/c\/hotjar/i },
  { name: "Matomo", category: "analytics", html: /matomo\.(?:js|php)|piwik\.(?:js|php)/i },
  { name: "Plausible", category: "analytics", html: /plausible\.io\/js/i },
  { name: "HubSpot", category: "analytics", html: /js\.hs-scripts\.com|js\.hs-analytics\.net/i },

  // Ad pixels
  { name: "Meta Pixel", category: "ads", html: /connect\.facebook\.net\/[^"']*\/fbevents\.js|fbq\(\s*['"]init['"]/i },
  { name: "Google Ads", category: "ads", html: /googleadservices\.com\/pagead\/conversion|gtag\/js\?id=AW-|['"]AW-\d{6,}['"]/i },
  { name: "TikTok Pixel", category: "ads", html: /analytics\.tiktok\.com\/i18n\/pixel/i },
  { name: "LinkedIn Insight", category: "ads", html: /snap\.licdn\.com\/li\.lms-analytics/i },
  { name: "Microsoft Ads (UET)", category: "ads", html: /bat\.bing\.com\/bat\.js/i },

  // Chat
  { name: "Intercom", category: "chat", html: /widget\.intercom\.io|js\.intercomcdn\.com/i },
  { name: "Drift", category: "chat", html: /js\.driftt\.com/i },
  { name: "Tawk.to", category: "chat", html: /embed\.tawk\.to/i },
  { name: "LiveChat", category: "chat", html: /cdn\.livechatinc\.com/i },
  { name: "Zendesk Chat", category: "chat", html: /static\.zdassets\.com|v2\.zopim\.com/i },
  { name: "Tidio", category: "chat", html: /code\.tidio\.co/i },
  { name: "Crisp", category: "chat", html: /client\.crisp\.chat/i },
  { name: "Podium", category: "chat", html: /connect\.podium\.com|podium-webchat/i },
  { name: "Birdeye", category: "reviews", html: /birdeye\.com\/(?:embed|widget)/i },
  { name: "Trustpilot", category: "reviews", html: /widget\.trustpilot\.com/i },
  { name: "Elfsight", category: "reviews", html: /elfsightcdn\.com|apps\.elfsight\.com/i },

  // Booking
  { name: "Calendly", category: "booking", html: /calendly\.com\/[a-z0-9_-]+/i },
  { name: "Acuity Scheduling", category: "booking", html: /acuityscheduling\.com|as\.me\//i },
  { name: "Square Appointments", category: "booking", html: /squareup\.com\/appointments|book\.squareup\.com/i },
  { name: "Vagaro", category: "booking", html: /vagaro\.com/i },
  { name: "Booksy", category: "booking", html: /booksy\.com/i },
  { name: "Fresha", category: "booking", html: /fresha\.com/i },
  { name: "Mindbody", category: "booking", html: /mindbodyonline\.com|healcode\.com|brandedweb\.mindbody/i },
  { name: "Zocdoc", category: "booking", html: /zocdoc\.com/i },
  { name: "LocalMed", category: "booking", html: /localmed\.com/i },
  { name: "NexHealth", category: "booking", html: /nexhealth\.com/i },
  { name: "Weave", category: "booking", html: /getweave\.com|weavehelp/i },
  { name: "OpenTable", category: "booking", html: /opentable\.(?:com|ca|co\.uk)\/(?:widget|restref|r\/)/i },
  { name: "Resy", category: "booking", html: /resy\.com\/cities|widgets\.resy\.com/i },
  { name: "SimplyBook.me", category: "booking", html: /simplybook\.(?:me|it)/i },
  { name: "Setmore", category: "booking", html: /setmore\.com/i },
  { name: "Housecall Pro", category: "booking", html: /housecallpro\.com/i },
  { name: "Jobber", category: "booking", html: /getjobber\.com|clienthub\.getjobber/i },
  { name: "ServiceTitan", category: "booking", html: /servicetitan\.com|st-scheduler/i },

  // Payments
  { name: "Stripe", category: "payments", html: /js\.stripe\.com/i },
  { name: "PayPal", category: "payments", html: /paypal\.com\/sdk\/js|paypalobjects\.com/i },
  { name: "Square", category: "payments", html: /web\.squarecdn\.com|squareup\.com\/(?:pay|checkout)/i },

  // Email marketing
  { name: "Mailchimp", category: "email", html: /chimpstatic\.com|list-manage\.com/i },
  { name: "Klaviyo", category: "email", html: /static\.klaviyo\.com/i },

  // Libraries
  {
    name: "jQuery",
    category: "library",
    html: /jquery[.-]?(?:\d|min|js|\.js)/i,
    version: /jquery[.-](\d+\.\d+(?:\.\d+)?)(?:\.min)?\.js|jquery(?:\.min)?\.js\?ver=(\d+\.\d+(?:\.\d+)?)|\/jquery\/(\d+\.\d+(?:\.\d+)?)\//i,
  },
  { name: "Bootstrap", category: "library", html: /bootstrap(?:\.min)?\.(?:css|js)/i },
];

/** Online-booking phrases that count even without a known booking tool. */
const BOOKING_TEXT = /\b(book (?:an |your )?(?:appointment|online|now|a table|a visit)|schedule (?:an |your )?(?:appointment|online|a visit|service)|request (?:an )?appointment|reserve (?:a table|now|online))\b/i;

export function detectTech(html: string, headers: Record<string, string>, cookieNames: string[]): TechItem[] {
  const generator = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i)?.[1]
    ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']generator["']/i)?.[1]
    ?? "";
  const found = new Map<string, TechItem>();
  for (const s of SIGS) {
    let hit = false;
    let version: string | null = null;
    if (s.html && s.html.test(html)) hit = true;
    if (s.generator) {
      const m = generator.match(s.generator);
      if (m) {
        hit = true;
        version = m[1] ?? null;
      }
    }
    if (s.header) {
      const v = headers[s.header[0]];
      if (v && s.header[1].test(v)) hit = true;
    }
    if (s.cookie && cookieNames.some((c) => s.cookie!.test(c))) hit = true;
    if (!hit) continue;
    if (s.version) {
      const m = html.match(s.version);
      version = m?.slice(1).find(Boolean) ?? version;
    }
    found.set(s.name, { name: s.name, category: s.category, version });
  }
  // A page builder implies WordPress.
  if ((found.has("Elementor") || found.has("Divi") || found.has("WooCommerce")) && !found.has("WordPress")) {
    found.set("WordPress", { name: "WordPress", category: "cms", version: null });
  }
  return [...found.values()];
}

export function hasBookingSignal(html: string, visibleText: string, tech: TechItem[]): boolean {
  return tech.some((t) => t.category === "booking") || BOOKING_TEXT.test(visibleText) || /href=["'][^"']*(?<![a-z])(?:book(?:ing|-online|-now|-appointment)?|appointments?|schedul(?:e|ing)|reserv(?:e|ations?))(?![a-z])[^"']*["']/i.test(html);
}
