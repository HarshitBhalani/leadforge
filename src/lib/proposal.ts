/**
 * Proposal document (HTML printed to PDF by Chrome, which shapes Arabic correctly).
 * All values are HTML-escaped. Prices come from the packages table, never from AI.
 */
import { money } from "./crm";
import type { Sender } from "./outreach";

export type ProposalData = {
  lang: "en" | "ar";
  number: string;
  date: string;
  validUntil: string;
  client: { name: string; nameLocal: string | null; address: string | null; city: string | null; website: string | null };
  sender: Sender;
  title: string;
  findings: string[];
  deliverables: string[];
  timelineDays: number;
  priceCents: number;
  discountCents: number;
  currency: string;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const T = {
  en: {
    proposal: "Proposal", for: "Prepared for", by: "Prepared by", date: "Date", valid: "Valid until", no: "No.",
    found: "What we found", foundIntro: "We reviewed your online presence. These points are costing you customers today:",
    plan: "What we will do", timeline: "Timeline", days: "working days from approval and receipt of content",
    investment: "Investment", subtotal: "Package price", discount: "Discount", total: "Total",
    terms: "Terms", termsList: ["50% to start, 50% on launch.", "Includes two rounds of revisions.", "Prices exclude third-party costs (domain, hosting, paid ads budget) unless listed."],
    next: "Next steps", nextList: ["Reply to approve this proposal.", "Short kick-off call to collect your content and preferences.", "We deliver, you review, we launch."],
    noFindings: "A fresh, professional online presence built to bring in enquiries.",
  },
  ar: {
    proposal: "عرض سعر", for: "مُقدَّم إلى", by: "مُقدَّم من", date: "التاريخ", valid: "صالح حتى", no: "رقم",
    found: "ما لاحظناه", foundIntro: "راجعنا حضوركم على الإنترنت، وهذه النقاط تُفقدكم عملاء اليوم:",
    plan: "ما سنقوم به", timeline: "المدة", days: "يوم عمل من الموافقة واستلام المحتوى",
    investment: "التكلفة", subtotal: "سعر الباقة", discount: "خصم", total: "الإجمالي",
    terms: "الشروط", termsList: ["50% عند البدء و50% عند الإطلاق.", "يشمل جولتين من التعديلات.", "الأسعار لا تشمل تكاليف الطرف الثالث (النطاق، الاستضافة، ميزانية الإعلانات) ما لم تُذكر."],
    next: "الخطوات التالية", nextList: ["الرد بالموافقة على هذا العرض.", "مكالمة قصيرة لاستلام المحتوى والتفضيلات.", "نُسلّم، تراجعون، ثم نُطلق الموقع."],
    noFindings: "حضور رقمي احترافي جديد مصمم لجلب المزيد من الاستفسارات.",
  },
};

export function proposalHtml(d: ProposalData): string {
  const t = T[d.lang];
  const ar = d.lang === "ar";
  const total = d.priceCents - d.discountCents;
  const s = d.sender;
  const clientName = ar && d.client.nameLocal ? d.client.nameLocal : d.client.name;
  // dir="auto" lets an English line inside an Arabic document keep its own direction ("1 month support").
  const li = (items: string[]) => items.map((x) => `<li dir="auto">${esc(x)}</li>`).join("");
  const ltr = (v: string) => `<span dir="ltr">${esc(v)}</span>`;
  const fromLines = [
    s.agency_name && `<bdi>${esc(s.agency_name)}</bdi>`,
    s.sender_name && `<bdi>${esc(s.sender_name)}</bdi>`,
    s.email && ltr(s.email),
    s.phone && ltr(s.phone),
    s.website && ltr(s.website),
  ].filter(Boolean).join("<br>");

  return `<!doctype html><html lang="${d.lang}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${esc(t.proposal)} ${esc(d.number)}</title>
<style>
@page{size:A4;margin:18mm 16mm}*{box-sizing:border-box}:root{color-scheme:light}html,body{background:#fff}
body{font-family:${ar ? "Tahoma, 'Segoe UI', Arial" : "'Segoe UI', system-ui, Arial"}, sans-serif;color:#0f172a;font-size:11pt;line-height:1.55;margin:0}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #2563eb;padding-bottom:14px;margin-bottom:18px}
.brand{font-size:20pt;font-weight:700;color:#2563eb}.meta{font-size:9.5pt;color:#475569;text-align:${ar ? "left" : "right"}}
h1{font-size:22pt;margin:0 0 4px}h2{font-size:13pt;margin:22px 0 8px;color:#1e3a8a;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
.parties{display:flex;gap:24px;margin:10px 0 6px}.party{flex:1;background:#f8fafc;border-radius:8px;padding:10px 12px;font-size:10pt}
.party b{display:block;font-size:8.5pt;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:2px}
ul{margin:6px 0;padding-${ar ? "right" : "left"}:18px}li{margin:3px 0}
.found li::marker{color:#dc2626}.plan li::marker{color:#16a34a}
table{width:100%;border-collapse:collapse;margin-top:6px}td{padding:8px 4px;border-bottom:1px solid #e2e8f0}td.n{text-align:${ar ? "left" : "right"};white-space:nowrap}
tr.total td{font-weight:700;font-size:13pt;border-bottom:none;border-top:2px solid #0f172a}
.muted{color:#64748b;font-size:9.5pt}.foot{margin-top:28px;font-size:9pt;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px}
</style></head><body>
<div class="top"><div><div class="brand">${esc(s.agency_name || s.sender_name || "Proposal")}</div><div class="muted">${fromLines}</div></div>
<div class="meta">${t.no} ${esc(d.number)}<br>${t.date}: ${esc(d.date)}<br>${t.valid}: ${esc(d.validUntil)}</div></div>
<h1>${esc(t.proposal)}: ${esc(d.title)}</h1>
<div class="parties">
<div class="party"><b>${t.for}</b>${esc(clientName)}${d.client.address || d.client.city ? `<br>${esc([d.client.address, d.client.city].filter(Boolean).join(", "))}` : ""}${d.client.website ? `<br><span dir="ltr">${esc(d.client.website)}</span>` : ""}</div>
<div class="party"><b>${t.by}</b>${esc(s.sender_name || "")}${s.agency_name ? `<br>${esc(s.agency_name)}` : ""}${s.postal_address ? `<br>${esc(s.postal_address)}` : ""}</div>
</div>
<h2>${t.found}</h2>
${d.findings.length ? `<p class="muted">${t.foundIntro}</p><ul class="found">${li(d.findings)}</ul>` : `<p>${t.noFindings}</p>`}
<h2>${t.plan}</h2><ul class="plan">${li(d.deliverables)}</ul>
<h2>${t.timeline}</h2><p>${d.timelineDays} ${t.days}</p>
<h2>${t.investment}</h2>
<table><tr><td>${t.subtotal}: ${esc(d.title)}</td><td class="n" dir="ltr">${esc(money(d.priceCents, d.currency))}</td></tr>
${d.discountCents ? `<tr><td>${t.discount}</td><td class="n" dir="ltr">− ${esc(money(d.discountCents, d.currency))}</td></tr>` : ""}
<tr class="total"><td>${t.total}</td><td class="n" dir="ltr">${esc(money(total, d.currency))}</td></tr></table>
<h2>${t.terms}</h2><ul>${li(t.termsList)}</ul>
<h2>${t.next}</h2><ol>${li(t.nextList)}</ol>
<div class="foot">${fromLines.replace(/<br>/g, " · ")}</div>
</body></html>`;
}
