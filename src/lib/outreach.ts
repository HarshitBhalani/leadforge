/**
 * Outreach message templates. Every sentence is filled only with facts from the listing and the audit,
 * so drafts never claim something we didn't check. (Optional AI polishing rewrites these drafts.)
 */
import type { Issue } from "./scoring";
import type { Lang } from "./countries";

export type Sender = {
  sender_name: string; agency_name: string; email: string; phone: string; website: string; postal_address: string; portfolio_url: string;
  sender_title?: string; meta_proof?: string;
};

export type LeadFacts = {
  name: string;
  niche: string;
  city: string | null;
  countryCode: string | null;
  websiteStatus: "none" | "social_only" | "has_site";
  reachability: string | null;
  websiteHost: string | null;
  socialHosts: string[]; // e.g. ["instagram.com", "facebook.com"]
  issues: Issue[];
  websiteScore: number | null;
  marketingScore: number | null;
  hasMockup: boolean;
};

export type Drafts = {
  email: { subject: string; body: string };
  whatsapp: string;
  instagram: string;
  call: string | null;
  followup1: string;
  followup2: string;
};

type Angle = "no_site" | "social_only" | "broken" | "weak_site" | "marketing";

export function pickAngle(f: LeadFacts): Angle {
  if (f.websiteStatus === "none") return "no_site";
  if (f.websiteStatus === "social_only") return "social_only";
  if (f.reachability && ["dns_error", "down", "timeout", "parked", "ssl_error", "invalid_url"].includes(f.reachability)) return "broken";
  if ((f.marketingScore ?? 0) > (f.websiteScore ?? 0)) return "marketing";
  return "weak_site";
}

// ---- wording per niche -------------------------------------------------------------------------
const NOUN: Record<string, { en: string; ar: string; de: string; customers: { en: string; ar: string; de: string } }> = {
  dentist: { en: "dental clinic", ar: "عيادة الأسنان", de: "Zahnarztpraxis", customers: { en: "patients", ar: "المرضى", de: "Patienten" } },
  hair_salon: { en: "salon", ar: "الصالون", de: "Salon", customers: { en: "clients", ar: "العملاء", de: "Kunden" } },
  beauty_salon: { en: "salon", ar: "الصالون", de: "Salon", customers: { en: "clients", ar: "العميلات", de: "Kundinnen" } },
  restaurant: { en: "restaurant", ar: "المطعم", de: "Restaurant", customers: { en: "guests", ar: "الزبائن", de: "Gäste" } },
  cafe: { en: "café", ar: "المقهى", de: "Café", customers: { en: "customers", ar: "الزبائن", de: "Kunden" } },
  gym: { en: "gym", ar: "النادي", de: "Studio", customers: { en: "members", ar: "المشتركين", de: "Mitglieder" } },
  lawyer: { en: "law firm", ar: "مكتب المحاماة", de: "Kanzlei", customers: { en: "clients", ar: "الموكلين", de: "Mandanten" } },
  chiropractor: { en: "clinic", ar: "العيادة", de: "Praxis", customers: { en: "patients", ar: "المرضى", de: "Patienten" } },
  real_estate: { en: "agency", ar: "المكتب العقاري", de: "Agentur", customers: { en: "clients", ar: "العملاء", de: "Kunden" } },
};
const DEFAULT_NOUN = { en: "business", ar: "نشاطكم التجاري", de: "Betrieb", customers: { en: "customers", ar: "العملاء", de: "Kunden" } };
const noun = (niche: string) => NOUN[niche] ?? DEFAULT_NOUN;

/** Customer-impact wording for the issues we mention (top 3 at most). */
const IMPACT: Record<string, { en: string; ar: string; de: string }> = {
  no_website: { en: "there is no website, so people searching on Google can't find you", ar: "لا يوجد موقع إلكتروني، فلا يجدكم من يبحث في جوجل", de: "es gibt keine Website, Sie sind bei Google kaum auffindbar" },
  social_only: { en: "there is only a social media page, no website of your own", ar: "يوجد حساب تواصل اجتماعي فقط، بدون موقع خاص بكم", de: "es gibt nur eine Social-Media-Seite, keine eigene Website" },
  site_dns: { en: "your website domain no longer works", ar: "نطاق موقعكم لم يعد يعمل", de: "Ihre Website-Domain funktioniert nicht mehr" },
  site_down: { en: "your website shows an error instead of your business", ar: "موقعكم يُظهر خطأً بدلاً من صفحتكم", de: "Ihre Website zeigt eine Fehlerseite" },
  site_timeout: { en: "your website doesn't load", ar: "موقعكم لا يفتح", de: "Ihre Website lädt nicht" },
  site_parked: { en: "your domain shows a parked placeholder page", ar: "نطاقكم يعرض صفحة متوقفة مؤقتة", de: "Ihre Domain zeigt nur eine Parkseite" },
  no_https: { en: "browsers show a \"Not secure\" warning on your site", ar: "المتصفح يُظهر تحذير \"غير آمن\" على موقعكم", de: "Browser zeigen auf Ihrer Seite „Nicht sicher“ an" },
  ssl_invalid: { en: "visitors get a security warning before your site opens", ar: "الزوار يرون تحذيراً أمنياً قبل فتح الموقع", de: "Besucher sehen vor dem Laden eine Sicherheitswarnung" },
  not_mobile: { en: "the site isn't built for phones, where most people search", ar: "الموقع غير مناسب للجوال، وأغلب البحث يتم من الجوال", de: "die Seite ist nicht für Smartphones optimiert" },
  slow_mobile: { en: "it loads very slowly on mobile", ar: "الموقع بطيء جداً على الجوال", de: "sie lädt auf dem Handy sehr langsam" },
  meh_mobile: { en: "it's a bit slow on mobile", ar: "الموقع بطيء قليلاً على الجوال", de: "sie ist auf dem Handy etwas langsam" },
  slow_server: { en: "the server responds slowly", ar: "الخادم بطيء في الاستجابة", de: "der Server antwortet langsam" },
  old_copyright: { en: "the footer still says {year}, so it looks unmaintained", ar: "تذييل الموقع ما زال يذكر سنة {year}، فيبدو غير محدّث", de: "im Footer steht noch {year}, die Seite wirkt veraltet" },
  legacy_html: { en: "it's built on outdated technology", ar: "الموقع مبني بتقنيات قديمة", de: "sie basiert auf veralteter Technik" },
  free_subdomain: { en: "it runs on a free builder address instead of your own domain", ar: "الموقع على رابط مجاني بدلاً من نطاق خاص بكم", de: "sie läuft unter einer kostenlosen Baukasten-Adresse" },
  thin_page: { en: "the home page has almost no information", ar: "الصفحة الرئيسية شبه فارغة من المعلومات", de: "die Startseite hat kaum Inhalt" },
  no_booking: { en: "{customers} can't book online and have to call", ar: "{customers} لا يستطيعون الحجز أونلاين", de: "{customers} können nicht online buchen" },
  no_cta: { en: "there's no contact form or tap-to-call button", ar: "لا يوجد نموذج تواصل أو زر اتصال سريع", de: "es gibt kein Kontaktformular und keinen Anruf-Button" },
  no_analytics: { en: "there's no visitor tracking, so you can't see where customers come from", ar: "لا توجد أدوات لقياس الزوار، فلا تعرفون من أين يأتي العملاء", de: "es gibt kein Besucher-Tracking" },
  no_pixel: { en: "there's no ad pixel, so ads can't be measured or retargeted", ar: "لا يوجد بكسل إعلانات، فلا يمكن قياس الإعلانات أو إعادة الاستهداف", de: "es gibt kein Werbe-Pixel für messbare Anzeigen" },
  no_title: { en: "the page has no title for Google", ar: "الصفحة بلا عنوان واضح لجوجل", de: "die Seite hat keinen Titel für Google" },
  weak_title: { en: "the Google title is weak", ar: "عنوان الصفحة في جوجل ضعيف", de: "der Google-Titel ist schwach" },
  no_meta_desc: { en: "Google shows random text under your listing (no description)", ar: "جوجل يعرض نصاً عشوائياً تحت رابطكم (لا يوجد وصف)", de: "Google zeigt keinen passenden Beschreibungstext" },
  poor_seo: { en: "the Google SEO score is low", ar: "تقييم السيو منخفض", de: "der SEO-Wert ist niedrig" },
  no_social: { en: "no social media profiles are linked", ar: "لا توجد روابط لحسابات التواصل الاجتماعي", de: "keine Social-Media-Profile verlinkt" },
  no_h1: { en: "the page has no main heading", ar: "الصفحة بلا عنوان رئيسي", de: "die Seite hat keine Hauptüberschrift" },
};

function impacts(f: LeadFacts, lang: Lang, area: "website" | "marketing" | null): string[] {
  const n = noun(f.niche);
  return f.issues
    .filter((i) => i.points > 0 && IMPACT[i.code] && (!area || i.area === area))
    .slice(0, 3)
    .map((i) =>
      IMPACT[i.code][lang]
        .replace("{year}", i.label.match(/(19|20)\d{2}/)?.[0] ?? "")
        .replace("{customers}", n.customers[lang]),
    );
}

const socialName = (hosts: string[], lang: Lang) => {
  const h = hosts.find((x) => /instagram/.test(x)) ?? hosts.find((x) => /facebook/.test(x)) ?? hosts[0];
  const base = h ? (/instagram/.test(h) ? "Instagram" : /facebook/.test(h) ? "Facebook" : h) : lang === "ar" ? "حسابات التواصل" : "social media";
  return base;
};

function brokenPhrase(f: LeadFacts, lang: Lang): string {
  const host = f.websiteHost ?? (lang === "ar" ? "موقعكم" : lang === "de" ? "Ihre Website" : "your website");
  const r = f.reachability;
  const t = {
    en: {
      dns_error: `${host} doesn't open anymore: the domain seems to have expired`,
      parked: `${host} shows a parked "domain" page instead of your business`,
      ssl_error: `${host} shows a security warning, so most visitors leave`,
      timeout: `${host} doesn't load (it times out)`,
      down: `${host} shows an error instead of your site`,
      invalid_url: `the website link on your listing is broken`,
    },
    ar: {
      dns_error: `الموقع ${host} لم يعد يفتح، ويبدو أن النطاق انتهى`,
      parked: `الموقع ${host} يعرض صفحة نطاق متوقفة بدلاً من نشاطكم`,
      ssl_error: `الموقع ${host} يُظهر تحذيراً أمنياً فيغادر أغلب الزوار`,
      timeout: `الموقع ${host} لا يفتح`,
      down: `الموقع ${host} يُظهر خطأً بدلاً من صفحتكم`,
      invalid_url: `رابط الموقع في صفحتكم غير صحيح`,
    },
    de: {
      dns_error: `${host} ist nicht mehr erreichbar, die Domain scheint abgelaufen`,
      parked: `${host} zeigt nur eine geparkte Domain-Seite`,
      ssl_error: `${host} zeigt eine Sicherheitswarnung`,
      timeout: `${host} lädt nicht`,
      down: `${host} zeigt eine Fehlerseite`,
      invalid_url: `der Website-Link in Ihrem Eintrag ist fehlerhaft`,
    },
  } as const;
  const table = t[lang] as Record<string, string>;
  return table[r ?? "down"] ?? table.down;
}

function signature(s: Sender, lang: Lang, withAddress: boolean): string {
  const lines = [s.sender_name || (lang === "ar" ? "[اسمك]" : "[Your name]"), s.agency_name, s.phone, s.website].filter(Boolean);
  if (withAddress && s.postal_address) lines.push(s.postal_address);
  return lines.join("\n");
}

const OPT_OUT = {
  en: "If this isn't relevant, just reply \"no thanks\" and I won't contact you again.",
  ar: "إذا لم يكن الموضوع مناسباً، يكفي الرد بـ \"لا شكراً\" ولن أتواصل معكم مرة أخرى.",
  de: "Falls das nicht passt, antworten Sie einfach kurz – dann melde ich mich nicht wieder.",
};

/** Build all drafts for a lead in one language. */
export function buildDrafts(f: LeadFacts, s: Sender, lang: Lang): Drafts {
  const angle = pickAngle(f);
  const n = noun(f.niche);
  const city = f.city ?? "";
  const me = s.sender_name || (lang === "ar" ? "[اسمك]" : "[your name]");
  const agency = s.agency_name ? (lang === "ar" ? ` من ${s.agency_name}` : lang === "de" ? ` von ${s.agency_name}` : ` from ${s.agency_name}`) : "";
  const needsAddress = f.countryCode === "US" || f.countryCode === "CA";
  const sig = signature(s, lang, needsAddress);
  const social = socialName(f.socialHosts, lang);
  const list = (items: string[]) => items.map((i) => `• ${i}`).join("\n");

  if (lang === "ar") {
    const hook: Record<Angle, string> = {
      no_site: `بحثت عن ${n.ar} في ${city} ووجدت ${f.name}، لكن لم أجد لكم موقعاً إلكترونياً.`,
      social_only: `تابعت صفحتكم على ${social} وأعجبني عملكم، لكن لاحظت أنه لا يوجد لكم موقع إلكتروني.`,
      broken: `حاولت زيارة موقعكم ولاحظت أن ${brokenPhrase(f, "ar")}.`,
      weak_site: `اطلعت على موقع ${f.name} ولاحظت بعض النقاط التي قد تُفقدكم عملاء:`,
      marketing: `اطلعت على موقع ${f.name} ولاحظت فرصاً لزيادة العملاء من الإنترنت:`,
    };
    const imp = impacts(f, "ar", angle === "marketing" ? "marketing" : angle === "weak_site" ? "website" : null);
    const value =
      angle === "marketing"
        ? `أساعد ${n.ar} في الكويت والخليج على قياس الإعلانات وجذب عملاء أكثر من جوجل وإنستغرام.`
        : `أصمم مواقع سريعة ومناسبة للجوال مع زر واتساب وحجز مباشر، حتى يجدكم ${n.customers.ar} على جوجل بسهولة.`;
    const mock = f.hasMockup ? "\nجهزت لكم تصميماً مبدئياً مجانياً للصفحة الرئيسية، ويسعدني إرساله لكم." : "";
    const body = `السلام عليكم،\n\nأنا ${me}${agency}. ${hook[angle]}${imp.length && (angle === "weak_site" || angle === "marketing") ? `\n${list(imp)}` : ""}\n\n${value}${mock}\n\nهل يناسبكم أن أرسل لكم فكرة سريعة؟\n\n${OPT_OUT.ar}\n\n${sig}`;
    const short = `السلام عليكم 👋 أنا ${me}${agency}. ${hook[angle]} ${angle === "marketing" ? "أقدر أساعدكم في جذب عملاء أكثر." : "أقدر أجهز لكم موقعاً بسيطاً وسريعاً مع زر واتساب وحجز."}${f.hasMockup ? " جهزت لكم تصميماً مبدئياً مجانياً، أرسله لكم؟" : " يناسبكم أرسل لكم مثالاً؟"}`;
    return {
      email: { subject: angle === "broken" ? `ملاحظة بخصوص موقع ${f.name}` : `فكرة سريعة لـ ${f.name}`, body },
      whatsapp: short,
      instagram: short,
      call: null,
      followup1: `السلام عليكم، أردت فقط المتابعة بخصوص رسالتي السابقة عن ${angle === "marketing" ? "التسويق" : "الموقع"}. هل ترغبون أن أرسل لكم ${f.hasMockup ? "التصميم المبدئي" : "مثالاً"}؟`,
      followup2: `آخر رسالة مني 🙏 إذا كان الوقت غير مناسب الآن فلا مشكلة. إن احتجتم موقعاً أو تسويقاً لاحقاً، يسعدني مساعدتكم. ${s.phone ? `رقمي: ${s.phone}` : ""}`.trim(),
    };
  }

  if (lang === "de") {
    const hook: Record<Angle, string> = {
      no_site: `ich habe nach ${n.de} in ${city} gesucht und ${f.name} gefunden – aber keine eigene Website.`,
      social_only: `ich habe Ihre ${social}-Seite gesehen, aber keine eigene Website gefunden.`,
      broken: `mir ist aufgefallen, dass ${brokenPhrase(f, "de")}.`,
      weak_site: `ich habe mir die Website von ${f.name} angesehen und ein paar Punkte bemerkt:`,
      marketing: `ich habe mir die Website von ${f.name} angesehen und Potenzial für mehr Anfragen gesehen:`,
    };
    const imp = impacts(f, "de", angle === "marketing" ? "marketing" : angle === "weak_site" ? "website" : null);
    const body = `Guten Tag,\n\n${hook[angle]}${imp.length && (angle === "weak_site" || angle === "marketing") ? `\n${list(imp)}` : ""}\n\nIch bin ${me}${agency} und baue schnelle, mobilfreundliche Websites für lokale Betriebe. Darf ich Ihnen unverbindlich eine kurze Idee schicken?\n\n${OPT_OUT.de}\n\n${sig}`;
    return {
      email: { subject: `Kurze Frage zu ${f.name}`, body },
      whatsapp: `Guten Tag, ${hook[angle]} Darf ich Ihnen eine kurze Idee schicken? – ${me}`,
      instagram: `Hallo! ${hook[angle]} Darf ich Ihnen eine kurze Idee schicken? 🙂`,
      call: null,
      followup1: `Guten Tag, ich wollte kurz an meine Nachricht zu ${f.name} erinnern. Soll ich Ihnen die Idee schicken?`,
      followup2: `Letzte kurze Nachricht von mir – falls es gerade nicht passt, kein Problem. Viel Erfolg weiterhin!`,
    };
  }

  // English
  const hook: Record<Angle, string> = {
    no_site: `I was looking for a ${n.en} in ${city} and found ${f.name}, but I couldn't find a website for you.`,
    social_only: `I came across your ${social} page and liked what I saw, but I couldn't find a website for ${f.name}.`,
    broken: `I tried to visit your website and noticed that ${brokenPhrase(f, "en")}.`,
    weak_site: `I had a look at ${f.name}'s website and noticed a few things that are probably costing you ${n.customers.en}:`,
    marketing: `I had a look at ${f.name}'s website and noticed a few quick wins for getting more ${n.customers.en} online:`,
  };
  const imp = impacts(f, "en", angle === "marketing" ? "marketing" : angle === "weak_site" ? "website" : null);
  const why =
    angle === "no_site" || angle === "social_only"
      ? `Most people search Google before they call, and without a site they can't see your services, hours or reviews in one place.`
      : angle === "broken"
        ? `Anyone who clicks your link on Google hits a dead end, and most will call the next ${n.en} instead.`
        : "";
  const value =
    angle === "marketing"
      ? `I help local businesses set up tracking, Google visibility and ads that actually bring in calls.`
      : `I build fast, mobile-friendly websites for local businesses, with click-to-call${["dentist", "hair_salon", "beauty_salon", "restaurant", "gym", "chiropractor"].includes(f.niche) ? " and online booking" : " and a quote form"}.`;
  const mock = f.hasMockup ? `\n\nI already sketched a free homepage mockup for ${f.name}. Happy to send it over, no strings attached.` : "";
  const body = `Hi ${f.name} team,\n\n${hook[angle]}${imp.length && (angle === "weak_site" || angle === "marketing") ? `\n${list(imp)}` : ""}${why ? `\n\n${why}` : ""}\n\nI'm ${me}${agency}. ${value}${mock}\n\nWould it be worth a quick 10-minute call this week?\n\n${OPT_OUT.en}\n\n${sig}`;
  const subject =
    angle === "broken" ? `Your website ${f.websiteHost ?? ""} isn't loading`.replace("  ", " ")
    : angle === "no_site" || angle === "social_only" ? `Website for ${f.name}?`
    : angle === "marketing" ? `Quick win for ${f.name}'s website`
    : `A few things I noticed on ${f.websiteHost ?? "your website"}`;
  const short = `Hi! I'm ${me}${agency}. ${hook[angle].replace(/:$/, ".")} ${angle === "marketing" ? "I can help you get more customers from Google and ads." : "I build simple, fast websites with a WhatsApp/call button."}${f.hasMockup ? " I made a free mockup for you, want me to send it?" : " Want me to send you a quick example?"}`;
  const callScript = [
    `Hi, is this ${f.name}? Great. My name is ${me}${agency}, I'll be quick.`,
    `${hook[angle].replace(/:$/, ".")}${imp.length ? ` For example, ${imp[0]}.` : ""}`,
    `I help ${n.en}s like yours fix exactly this${f.hasMockup ? ", and I already made a free homepage mockup for you" : ""}.`,
    `Who's the best person to talk to about the website? / Can I email you a short example?`,
    `If no: "No problem at all, thanks for your time!"`,
  ].join("\n\n");

  return {
    email: { subject, body },
    whatsapp: short,
    instagram: short,
    call: callScript,
    followup1: `Hi ${f.name} team, just following up on my note about ${angle === "marketing" ? "getting more customers online" : "your website"}. ${f.hasMockup ? "Should I send over the mockup?" : "Would a quick example help?"}\n\n${sig}`,
    followup2: `Hi, last note from me. If now isn't the right time, no worries at all. If you ever want help with ${angle === "marketing" ? "marketing" : "a website"}, just reply to this email.\n\n${OPT_OUT.en}\n\n${sig}`,
  };
}

/** One issue in customer-impact words (used in proposals). Falls back to the English audit label. */
export function issuePhrase(i: Issue, lang: Lang, niche: string): string {
  const t = IMPACT[i.code]?.[lang];
  if (!t) return i.label;
  const s = t.replace("{year}", i.label.match(/(19|20)\d{2}/)?.[0] ?? "").replace("{customers}", noun(niche).customers[lang]);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
