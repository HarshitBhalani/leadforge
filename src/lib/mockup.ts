/**
 * Concept homepage for a business that has no (working) website. Self-contained HTML:
 * no scripts, no external fonts or images. Every value from listing data is HTML-escaped.
 */
import type { Lang } from "./countries";

export type MockupInput = {
  name: string;
  nameLocal: string | null;
  niche: string;
  city: string | null;
  address: string | null;
  phone: string | null; // display format
  whatsapp: boolean;
  agency: string;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Theme = { from: string; to: string; accent: string; icon: string };
const THEMES: Record<string, Theme> = {
  dentist: { from: "#0e7490", to: "#0891b2", accent: "#06b6d4", icon: "🦷" },
  hair_salon: { from: "#831843", to: "#be185d", accent: "#f472b6", icon: "✂️" },
  beauty_salon: { from: "#701a75", to: "#a21caf", accent: "#e879f9", icon: "💅" },
  restaurant: { from: "#7c2d12", to: "#c2410c", accent: "#fb923c", icon: "🍽️" },
  cafe: { from: "#78350f", to: "#a16207", accent: "#facc15", icon: "☕" },
  gym: { from: "#111827", to: "#374151", accent: "#22c55e", icon: "🏋️" },
  plumber: { from: "#1e3a8a", to: "#1d4ed8", accent: "#38bdf8", icon: "🔧" },
  hvac: { from: "#0c4a6e", to: "#0369a1", accent: "#7dd3fc", icon: "❄️" },
  electrician: { from: "#422006", to: "#a16207", accent: "#fde047", icon: "⚡" },
  roofer: { from: "#3f3f46", to: "#52525b", accent: "#f97316", icon: "🏠" },
  lawyer: { from: "#1c1917", to: "#44403c", accent: "#d6b36a", icon: "⚖️" },
  real_estate: { from: "#14532d", to: "#15803d", accent: "#86efac", icon: "🏡" },
  auto_repair: { from: "#18181b", to: "#3f3f46", accent: "#ef4444", icon: "🚗" },
};
const DEFAULT_THEME: Theme = { from: "#1e293b", to: "#334155", accent: "#60a5fa", icon: "⭐" };

type Copy = { tagline: string; services: string[]; cta: string; why: string[] };
const COPY_EN: Record<string, Copy> = {
  dentist: { tagline: "Gentle, modern dental care for the whole family", services: ["Check-ups & cleaning", "Teeth whitening", "Implants & crowns", "Emergency appointments"], cta: "Book an appointment", why: ["Same-week appointments", "Friendly, experienced team", "Clear prices before treatment"] },
  hair_salon: { tagline: "Cuts, colour and styling you'll love", services: ["Haircuts & styling", "Colour & highlights", "Treatments", "Bridal & events"], cta: "Book your visit", why: ["Experienced stylists", "Premium products", "Easy online booking"] },
  beauty_salon: { tagline: "Beauty, nails and self-care in one place", services: ["Nails & manicure", "Facials & skin care", "Lashes & brows", "Bridal packages"], cta: "Book now", why: ["Hygienic, relaxing space", "Skilled specialists", "Easy online booking"] },
  restaurant: { tagline: "Fresh food, warm welcome", services: ["Dine-in", "Takeaway", "Delivery", "Private events"], cta: "Reserve a table", why: ["Fresh ingredients daily", "Family-friendly", "Easy reservations"] },
  plumber: { tagline: "Fast, reliable plumbing when you need it", services: ["Leaks & repairs", "Drain cleaning", "Water heaters", "24/7 emergencies"], cta: "Get a free quote", why: ["Licensed & insured", "Upfront pricing", "Fast response"] },
};
const COPY_AR: Record<string, Copy> = {
  dentist: { tagline: "رعاية أسنان حديثة ولطيفة لكل العائلة", services: ["الفحص والتنظيف", "تبييض الأسنان", "الزراعة والتيجان", "مواعيد الطوارئ"], cta: "احجز موعدك", why: ["مواعيد سريعة", "فريق ودود وخبير", "أسعار واضحة"] },
  hair_salon: { tagline: "قصات وألوان وتسريحات ستحبونها", services: ["القص والتصفيف", "الصبغة والهايلايت", "العلاجات", "تجهيز العرائس"], cta: "احجز زيارتك", why: ["خبيرات متمرسات", "منتجات فاخرة", "حجز سهل أونلاين"] },
  beauty_salon: { tagline: "الجمال والعناية في مكان واحد", services: ["الأظافر والمانيكير", "العناية بالبشرة", "الرموش والحواجب", "باقات العرائس"], cta: "احجزي الآن", why: ["مكان نظيف ومريح", "متخصصات ماهرات", "حجز سهل أونلاين"] },
  restaurant: { tagline: "أكل طازج وضيافة دافئة", services: ["تناول في المطعم", "طلبات خارجية", "توصيل", "مناسبات خاصة"], cta: "احجز طاولة", why: ["مكونات طازجة يومياً", "مناسب للعائلات", "حجز سهل"] },
};
const GENERIC_EN: Copy = { tagline: "Quality service you can count on", services: ["Our services", "Consultations", "Packages", "Contact us"], cta: "Contact us", why: ["Experienced team", "Fair prices", "Fast response"] };
const GENERIC_AR: Copy = { tagline: "خدمة مميزة يمكنكم الاعتماد عليها", services: ["خدماتنا", "الاستشارات", "الباقات", "تواصل معنا"], cta: "تواصل معنا", why: ["فريق خبير", "أسعار مناسبة", "استجابة سريعة"] };

export function mockupHtml(m: MockupInput, lang: Lang = "en"): string {
  const ar = lang === "ar";
  const t = THEMES[m.niche] ?? DEFAULT_THEME;
  const c = ar ? COPY_AR[m.niche] ?? GENERIC_AR : COPY_EN[m.niche] ?? GENERIC_EN;
  const title = ar && m.nameLocal ? m.nameLocal : m.name;
  const sub = ar && m.nameLocal ? m.name : m.nameLocal;
  const L = ar
    ? { services: "خدماتنا", why: "لماذا تختارنا", visit: "زورونا", call: "اتصل الآن", wa: "واتساب", concept: "تصميم مقترح من" }
    : { services: "Our services", why: "Why choose us", visit: "Visit us", call: "Call now", wa: "WhatsApp", concept: "Concept design by" };

  return `<!doctype html><html lang="${ar ? "ar" : "en"}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:${ar ? "Tahoma, 'Segoe UI', Arial" : "'Segoe UI', system-ui, -apple-system, Roboto, Arial"}, sans-serif;color:#0f172a;background:#fff;line-height:1.55}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
nav{position:absolute;inset:0 0 auto 0;padding:20px 0}nav .wrap{display:flex;align-items:center;justify-content:space-between;color:#fff}
.brand{font-weight:700;font-size:20px;display:flex;gap:10px;align-items:center}.brand i{font-style:normal;background:rgba(255,255,255,.15);border-radius:12px;padding:6px 9px}
.navlinks{display:flex;gap:28px;font-size:15px;opacity:.9}
header{background:linear-gradient(135deg,${t.from},${t.to});color:#fff;padding:150px 0 110px;position:relative;overflow:hidden}
header:after{content:"";position:absolute;width:520px;height:520px;border-radius:50%;background:${t.accent};opacity:.18;${ar ? "left" : "right"}:-120px;top:-160px}
h1{font-size:54px;line-height:1.1;max-width:720px;letter-spacing:-.02em}.sub{opacity:.8;margin-top:8px;font-size:18px}
.tag{font-size:22px;margin-top:18px;max-width:620px;opacity:.95}
.ctas{display:flex;gap:14px;margin-top:34px;flex-wrap:wrap}.btn{display:inline-block;padding:15px 26px;border-radius:14px;font-weight:700;font-size:16px;text-decoration:none}
.btn.primary{background:#fff;color:${t.from}}.btn.ghost{border:2px solid rgba(255,255,255,.6);color:#fff}.btn.wa{background:#22c55e;color:#fff}
section{padding:80px 0}h2{font-size:34px;margin-bottom:28px;letter-spacing:-.01em}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}.card{border:1px solid #e2e8f0;border-radius:18px;padding:26px;background:#fff;box-shadow:0 6px 24px rgba(15,23,42,.06)}
.card b{display:block;font-size:18px;margin-top:12px}.dot{width:42px;height:42px;border-radius:12px;background:${t.accent}33;display:flex;align-items:center;justify-content:center;font-size:20px}
.why{background:#f8fafc}.why ul{list-style:none;display:grid;grid-template-columns:repeat(3,1fr);gap:18px}.why li{background:#fff;border-radius:16px;padding:22px;font-weight:600;border:1px solid #e2e8f0}
.why li:before{content:"✓";display:inline-flex;width:28px;height:28px;border-radius:50%;background:${t.accent};color:#fff;align-items:center;justify-content:center;margin-${ar ? "left" : "right"}:10px}
.visit{display:grid;grid-template-columns:1.2fr 1fr;gap:28px;align-items:stretch}.map{border-radius:20px;background:linear-gradient(135deg,#e2e8f0,#f1f5f9);min-height:220px;display:flex;align-items:center;justify-content:center;font-size:44px}
.info{border-radius:20px;background:${t.from};color:#fff;padding:32px}.info p{margin:10px 0;font-size:17px;opacity:.95}
footer{padding:28px 0;color:#64748b;font-size:13px;border-top:1px solid #e2e8f0}
@media (max-width:760px){h1{font-size:38px}.grid,.why ul,.visit{grid-template-columns:1fr}.navlinks{display:none}header{padding:120px 0 80px}}
</style></head><body>
<nav><div class="wrap"><div class="brand"><i>${t.icon}</i>${esc(title)}</div><div class="navlinks"><span>${L.services}</span><span>${L.why}</span><span>${L.visit}</span></div></div></nav>
<header><div class="wrap"><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ""}<p class="tag">${esc(c.tagline)}${m.city ? ` · ${esc(m.city)}` : ""}</p>
<div class="ctas"><a class="btn primary">${esc(c.cta)}</a>${m.phone ? `<a class="btn ghost">${L.call}: <span dir="ltr">${esc(m.phone)}</span></a>` : ""}${m.whatsapp ? `<a class="btn wa">${L.wa}</a>` : ""}</div></div></header>
<section><div class="wrap"><h2>${L.services}</h2><div class="grid">${c.services.map((s) => `<div class="card"><div class="dot">${t.icon}</div><b>${esc(s)}</b></div>`).join("")}</div></div></section>
<section class="why"><div class="wrap"><h2>${L.why}</h2><ul>${c.why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div></section>
<section><div class="wrap"><h2>${L.visit}</h2><div class="visit"><div class="map">📍</div><div class="info"><p><b>${esc(title)}</b></p>${m.address || m.city ? `<p>${esc([m.address, m.city].filter(Boolean).join(", "))}</p>` : ""}${m.phone ? `<p><span dir="ltr">${esc(m.phone)}</span></p>` : ""}</div></div></div></section>
<footer><div class="wrap">${L.concept} ${esc(m.agency || "LeadForge")} · © ${new Date().getFullYear()} ${esc(title)}</div></footer>
</body></html>`;
}
