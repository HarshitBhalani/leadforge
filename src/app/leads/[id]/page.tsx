import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { pool } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getNiche } from "@/lib/niches";
import { scoreBand, type Issue, type TechItem } from "@/lib/scoring";
import { Header } from "@/components/header";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge, Check, EmptyState, IssueChip, ScoreBar, ScorePill, SectionTitle, WebsiteBadge, buttonGhost, card, cardPad, link } from "@/components/ui";
import { phoneForCountry, socialLabel, telForCountry, telHref } from "@/lib/format";
import { generateMockup, polishMessages, reauditLead, speedTestLead } from "../actions";
import { countryProfile, LANG_LABEL, type Lang } from "@/lib/countries";
import { buildDrafts, type Drafts, type Sender } from "@/lib/outreach";
import { displayPhone, whatsappLink } from "@/lib/phone";
import { OutreachPanel } from "@/components/outreach-panel";
import { type Stage } from "@/lib/crm";
import { dncMatches } from "@/lib/crm-db";
import { CrmSection } from "./crm-section";
import { EmailSection } from "./email-section";
import { AdsSection } from "./ads-section";
import { MetaSection } from "./meta-section";

type Lead = {
  id: string; search_id: string; name: string; category: string | null; address: string | null; city: string | null;
  region: string | null; postcode: string | null; country_code: string | null; lat: number | null; lng: number | null;
  phone: string | null; email: string | null; website: string | null; website_status: string; socials: string[];
  sources: string[]; source_ids: Record<string, string[]>; confidence: number | null; is_chain: boolean;
  website_score: number | null; marketing_score: number | null; niche: string; location_query: string;
  name_local: string | null; ai_status: string; ai_error: string | null; created_by: string;
  ads_confirmed: string[]; social_last_post: string | null; ads_checked_at: Date | null;
  stage: Stage; owner_id: string | null; next_followup: string | null; lost_reason: string | null; first_contacted_at: Date | null;
};
type Contact = { kind: "email" | "phone" | "whatsapp" | "social"; value: string; source: string; confidence: number; mx_ok: boolean | null; is_role: boolean | null; verified_at: Date | null };
type Mockup = { status: string; lang: string; error: string | null; updated_at: Date };
type AiMsg = { channel: string; lang: string; subject: string | null; body: string };
type OutChannel = "email" | "whatsapp" | "instagram" | "call" | "followup1" | "followup2";

const hostOnly = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};
type Audit = {
  status: string; checked_url: string | null; final_url: string | null; http_status: number | null; reachability: string | null;
  https: boolean | null; ssl_ok: boolean | null; response_ms: number | null; html_bytes: number | null; title: string | null;
  meta_description: string | null; h1_count: number | null; has_viewport: boolean | null; lang: string | null;
  copyright_year: number | null; visible_text_chars: number | null; legacy_html: string[]; has_booking: boolean | null;
  has_contact_form: boolean | null; has_tel_link: boolean | null; site_socials: string[]; site_emails: string[];
  site_phones: string[]; tech: TechItem[]; lighthouse_status: string;
  lighthouse: { performance: number; accessibility: number; bestPractices: number; seo: number; lcpMs: number | null; cls: number | null; tbtMs: number | null } | null;
  lighthouse_error: string | null; issues: Issue[]; error: string | null; audited_at: Date | null; lighthouse_at: Date | null;
};

const CATEGORY_LABEL: Record<string, string> = {
  cms: "CMS", builder: "Site builder", ecommerce: "E-commerce", analytics: "Analytics", tag_manager: "Tag manager",
  ads: "Ad pixels", chat: "Live chat", booking: "Booking", payments: "Payments", reviews: "Reviews",
  email: "Email marketing", library: "Libraries", framework: "Framework",
};

function safeHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
const pretty = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

export default async function LeadPage(props: PageProps<"/leads/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  if (!z.uuid().safeParse(id).success) notFound();

  const l = await pool.query<Lead>(
    `SELECT b.*, s.niche, s.location_query, s.created_by FROM businesses b JOIN searches s ON s.id = b.search_id WHERE b.id = $1`,
    [id],
  );
  const lead = l.rows[0];
  if (!lead) notFound();
  const [aQ, cQ, mQ, aiQ, sQ] = await Promise.all([
    pool.query<Audit>("SELECT * FROM audits WHERE business_id = $1", [id]),
    pool.query<Contact>("SELECT kind, value, source, confidence, mx_ok, is_role, verified_at FROM contacts WHERE business_id = $1 ORDER BY kind, confidence DESC", [id]),
    pool.query<Mockup>("SELECT status, lang, error, updated_at FROM mockups WHERE business_id = $1", [id]),
    pool.query<AiMsg>("SELECT channel, lang, subject, body FROM messages WHERE business_id = $1 ORDER BY created_at DESC", [id]),
    pool.query<Sender>("SELECT * FROM sender_settings WHERE user_id = $1", [user.id]),
  ]);
  const a = aQ.rows[0] ?? null;
  const contacts = cQ.rows;
  const mockup = mQ.rows[0] ?? null;
  const sender: Sender = sQ.rows[0] ?? { sender_name: user.name ?? "", agency_name: "", email: "", phone: "", website: "", postal_address: "", portfolio_url: "" };
  const country = countryProfile(lead.country_code);
  const bestEmail = contacts.find((c) => c.kind === "email" && c.mx_ok !== false)?.value ?? null;
  const bestWa = contacts.find((c) => c.kind === "whatsapp")?.value ?? null;
  const socialsAll = [...(lead.socials ?? []), ...(a?.site_socials ?? [])];
  const facts = {
    name: lead.name, niche: lead.niche, city: lead.city, countryCode: lead.country_code,
    websiteStatus: lead.website_status as "none" | "social_only" | "has_site", reachability: a?.reachability ?? null,
    websiteHost: hostOnly(a?.final_url ?? lead.website),
    socialHosts: [...new Set(socialsAll.map(hostOnly).filter((h): h is string => !!h))],
    issues: a?.issues ?? [], websiteScore: lead.website_score, marketingScore: lead.marketing_score,
    hasMockup: mockup?.status === "done",
  };
  const drafts: Partial<Record<Lang, Drafts>> = {};
  for (const lg of country.langs) drafts[lg] = buildDrafts(facts, sender, lg);
  const channelsOrder: OutChannel[] = [];
  for (const c of country.channels) if (c !== "linkedin") channelsOrder.push(c);
  for (const c of ["email", "whatsapp", "instagram", "call"] as const) if (!channelsOrder.includes(c)) channelsOrder.push(c);
  channelsOrder.push("followup1", "followup2");
  const brokenOrNone = lead.website_status !== "has_site" || ["dns_error", "down", "timeout", "parked", "ssl_error", "invalid_url"].includes(a?.reachability ?? "");
  const mockBusy = mockup?.status === "queued" || mockup?.status === "running";
  const aiBusy = lead.ai_status === "queued" || lead.ai_status === "running";
  const findQ = encodeURIComponent([lead.name, lead.city].filter(Boolean).join(" "));
  const needsAddress = (lead.country_code === "US" || lead.country_code === "CA") && !sender.postal_address;
  const senderIncomplete = !sender.sender_name || !sender.agency_name || needsAddress;
  const mockT = mockup ? new Date(mockup.updated_at).getTime() : 0;
  const adsBusy = !!(await pool.query("SELECT 1 FROM ad_scans WHERE business_id = $1 AND status IN ('pending', 'running')", [id])).rowCount;
  const [dnc, pdfBusy] = await Promise.all([
    dncMatches(id),
    pool.query("SELECT 1 FROM proposals WHERE business_id = $1 AND pdf_status IN ('queued', 'running')", [id]).then((r) => !!r.rowCount),
  ]);
  const blocked = dnc.length > 0;
  const leadAlerts = (await pool.query<{ id: number; detail: string; created_at: Date }>("SELECT id, detail, created_at FROM alerts WHERE business_id = $1 AND NOT seen ORDER BY created_at DESC LIMIT 5", [id])).rows;

  const issues = a?.issues ?? [];
  const webIssues = issues.filter((i) => i.area === "website");
  const mktIssues = issues.filter((i) => i.area === "marketing");
  const auditing = a?.status === "pending" || a?.status === "running";
  const lhBusy = a?.lighthouse_status === "queued" || a?.lighthouse_status === "running";
  const hasSite = lead.website_status === "has_site";
  const site = safeHref(a?.final_url ?? lead.website);
  const mapsQ = [lead.name, lead.address, lead.city, lead.region].filter(Boolean).join(", ");
  const techByCat = new Map<string, TechItem[]>();
  for (const t of a?.tech ?? []) techByCat.set(t.category, [...(techByCat.get(t.category) ?? []), t]);
  const socials = [...new Set([...(lead.socials ?? []), ...(a?.site_socials ?? [])])].map(safeHref).filter((s): s is string => !!s);

  return (
    <>
      <Header email={user.email} />
      <AutoRefresh active={auditing || lhBusy || mockBusy || aiBusy || pdfBusy || adsBusy} seconds={4} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <Link href={`/searches/${lead.search_id}`} className="text-sm text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
            ← {getNiche(lead.niche)?.label ?? lead.niche} in {lead.location_query}
          </Link>
        </div>

        {/* Header card */}
        <section className={cardPad}>
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight">{lead.name}</h1>
                {lead.name_local && <span dir="auto" className="text-lg text-zinc-500">{lead.name_local}</span>}
                <WebsiteBadge status={lead.website_status} reachability={a?.reachability} />
                {lead.is_chain && <Badge tone="violet">Chain</Badge>}
              </div>
              <p className="mt-1 text-sm text-zinc-500">
                {[lead.category?.replace(/_/g, " "), [lead.address, lead.city, lead.region, lead.postcode].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
              </p>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {lead.phone && <a className={link} href={telForCountry(lead.phone, lead.country_code)}>Call {phoneForCountry(lead.phone, lead.country_code)}</a>}
                {bestWa && <a className="font-medium text-emerald-600 hover:underline dark:text-emerald-400" href={whatsappLink(bestWa)} target="_blank" rel="noopener noreferrer">WhatsApp {displayPhone(bestWa)} ↗</a>}
                {lead.email && <a className={link} href={`mailto:${lead.email}`}>Email {lead.email}</a>}
                {site && <a className={link} href={site} target="_blank" rel="noopener noreferrer nofollow">{pretty(site)} ↗</a>}
                <a className={link} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQ)}`} target="_blank" rel="noopener noreferrer">Google Maps + reviews ↗</a>
              </div>
              {socials.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {socials.slice(0, 6).map((s) => (
                    <a key={s} href={s} target="_blank" rel="noopener noreferrer nofollow" className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300">
                      {socialLabel(s)}
                    </a>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-4">
              <ScoreBlock label="Website" score={lead.website_score} />
              <ScoreBlock label="Marketing" score={lead.marketing_score} />
            </div>
          </div>
        </section>

        {blocked && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            <b>Do not contact.</b> This lead matches the do-not-contact list ({dnc.map((d) => `${d.kind}: ${d.value}`).join(", ")}). Sending is disabled.
          </div>
        )}

        {leadAlerts.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <b>What changed:</b>
            <ul className="mt-1 list-disc ps-5">
              {leadAlerts.map((al) => <li key={al.id}>{al.detail} <span className="text-xs opacity-70">({al.created_at.toLocaleDateString("en-GB")})</span></li>)}
            </ul>
          </div>
        )}

        <CrmSection lead={lead} userId={user.id} blocked={blocked} />

        {/* Outreach */}
        <div className="grid gap-6 lg:grid-cols-3">
          <section className={`${cardPad} lg:col-span-2`}>
            <SectionTitle
              action={
                <form action={polishMessages}>
                  <input type="hidden" name="id" value={lead.id} />
                  <button className={buttonGhost} disabled={aiBusy} title="Rewrites the drafts with a local AI model (Ollama)">
                    {aiBusy ? "AI is writing..." : "Polish with AI"}
                  </button>
                </form>
              }
            >
              Ready-to-send messages
            </SectionTitle>
            {senderIncomplete && (
              <p className="mb-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
                {needsAddress
                  ? <>Add your postal address in <Link href="/settings" className="font-semibold underline">Settings</Link>: cold emails to the US and Canada must include it.</>
                  : <>Add your name and agency in <Link href="/settings" className="font-semibold underline">Settings</Link> so drafts are signed properly.</>}
              </p>
            )}
            {lead.ai_status === "failed" && lead.ai_error && <p className="mb-3 text-xs text-amber-700 dark:text-amber-400">AI: {lead.ai_error}</p>}
            <OutreachPanel
              drafts={drafts}
              ai={aiQ.rows}
              langs={country.langs}
              email={bestEmail}
              whatsapp={bestWa}
              emailRule={country.email}
              channelsOrder={channelsOrder}
              leadId={lead.id}
              blocked={blocked}
            />
          </section>

          <div className="space-y-6">
            <section className={cardPad}>
              <SectionTitle>Contacts</SectionTitle>
              {contacts.length === 0 ? (
                <p className="text-sm text-zinc-500">No contact details in the data.</p>
              ) : (
                <ul className="space-y-2.5">
                  {contacts.map((c) => (
                    <li key={c.kind + c.value} className="flex items-start gap-3 text-sm">
                      <Badge tone={c.kind === "whatsapp" ? "green" : c.kind === "email" ? "blue" : c.kind === "phone" ? "gray" : "violet"}>{c.kind}</Badge>
                      <div className="min-w-0 flex-1">
                        <div className="truncate" dir="ltr">
                          {c.kind === "phone" ? (
                            <a className="hover:underline" href={telHref(c.value)}>{displayPhone(c.value)}</a>
                          ) : c.kind === "whatsapp" ? (
                            <a className={link} href={whatsappLink(c.value)} target="_blank" rel="noopener noreferrer">{displayPhone(c.value)}</a>
                          ) : c.kind === "social" ? (
                            <a className={link} href={safeHref(c.value) ?? "#"} target="_blank" rel="noopener noreferrer nofollow">{socialLabel(c.value)}</a>
                          ) : (
                            c.value
                          )}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {c.source.replace("listing:", "listing · ").replace("website:", "website · ").replace("inferred:", "guess · ")}
                          {c.kind === "email" && c.mx_ok === false && " · domain doesn't accept mail"}
                          {c.kind === "email" && c.is_role && " · shared inbox"}
                        </div>
                      </div>
                      <span className="w-14 shrink-0 pt-1.5" title={`Confidence ${Math.round(c.confidence * 100)}%`}>
                        <ScoreBar value={Math.round(c.confidence * 100)} tone={c.confidence >= 0.75 ? "green" : c.confidence >= 0.5 ? "amber" : "red"} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                <span className="text-zinc-500">Find more:</span>
                <a className={link} href={`https://www.google.com/search?q=${findQ}`} target="_blank" rel="noopener noreferrer">Google</a>
                <a className={link} href={`https://www.google.com/search?q=site%3Ainstagram.com+${findQ}`} target="_blank" rel="noopener noreferrer">Instagram</a>
                <a className={link} href={`https://www.google.com/search?q=site%3Afacebook.com+${findQ}`} target="_blank" rel="noopener noreferrer">Facebook</a>
                <a className={link} href={`https://www.google.com/search?q=site%3Alinkedin.com+${findQ}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>
              </div>
            </section>

            <section className={cardPad}>
              <SectionTitle>{country.name}: how to reach out</SectionTitle>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {country.channels.map((c, i) => (
                  <Badge key={c} tone={i === 0 ? "green" : "gray"}>{i === 0 ? `best: ${c}` : c}</Badge>
                ))}
                <Badge tone={country.email === "ok" ? "green" : country.email === "caution" ? "amber" : "red"}>cold email: {country.email}</Badge>
                {country.langs.map((lg) => <Badge key={lg}>{LANG_LABEL[lg]}</Badge>)}
              </div>
              <ul className="list-disc space-y-1.5 ps-4 text-xs text-zinc-600 dark:text-zinc-400">
                {country.rules.map((r) => <li key={r}>{r}</li>)}
              </ul>
              <p className="mt-3 text-xs text-zinc-400">Practical guidance, not legal advice.</p>
            </section>
          </div>
        </div>

        <AdsSection lead={{ ...lead, final_url: a?.final_url ?? null }} />

        <MetaSection leadId={lead.id} userId={user.id} />

        <EmailSection leadId={lead.id} leadName={lead.name} countryCode={lead.country_code} drafts={drafts} blocked={blocked} senderName={sender.sender_name} />

        {brokenOrNone && (
          <section className={cardPad}>
            <SectionTitle
              action={
                <div className="flex flex-wrap gap-2">
                  {country.langs.filter((lg) => lg !== "de").map((lg) => (
                    <form key={lg} action={generateMockup}>
                      <input type="hidden" name="id" value={lead.id} />
                      <input type="hidden" name="lang" value={lg} />
                      <button className={buttonGhost} disabled={mockBusy}>
                        {mockBusy ? "Rendering..." : `${mockup?.status === "done" ? "Redo" : "Create"} mockup (${LANG_LABEL[lg]})`}
                      </button>
                    </form>
                  ))}
                </div>
              }
            >
              Free homepage mockup
            </SectionTitle>
            {mockup?.status === "done" ? (
              <div className="grid gap-4 md:grid-cols-[1fr_200px]">
                <a href={`/api/leads/${lead.id}/mockup?t=${mockT}`} target="_blank" rel="noopener noreferrer" className="block max-h-[420px] overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/leads/${lead.id}/mockup?t=${mockT}`} alt="Desktop mockup" className="w-full" />
                </a>
                <div className="space-y-3">
                  <a href={`/api/leads/${lead.id}/mockup?v=m&t=${mockT}`} target="_blank" rel="noopener noreferrer" className="block max-h-[420px] overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/leads/${lead.id}/mockup?v=m&t=${mockT}`} alt="Mobile mockup" className="w-full" />
                  </a>
                  <div className="flex flex-wrap gap-2">
                    <a className={buttonGhost} href={`/api/leads/${lead.id}/mockup?download=1`}>Download desktop</a>
                    <a className={buttonGhost} href={`/api/leads/${lead.id}/mockup?v=m&download=1`}>Download mobile</a>
                  </div>
                  <p className="text-xs text-zinc-500">Attach it on WhatsApp or email. Drafts mention the mockup once it exists.</p>
                </div>
              </div>
            ) : mockBusy ? (
              <EmptyState title="Rendering the mockup...">Takes a few seconds.</EmptyState>
            ) : (
              <EmptyState title={mockup?.status === "failed" ? "Mockup failed" : "No mockup yet"}>
                {mockup?.error ?? "A concept homepage with their name, phone and city. Sending it with the first message gets far more replies."}
              </EmptyState>
            )}
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Issues */}
          <section className={`${cardPad} lg:col-span-2`}>
            <SectionTitle
              action={
                hasSite && (
                  <form action={reauditLead}>
                    <input type="hidden" name="id" value={lead.id} />
                    <button className={buttonGhost} disabled={auditing}>{auditing ? "Checking..." : "Re-check website"}</button>
                  </form>
                )
              }
            >
              Why this is a lead
            </SectionTitle>
            {auditing ? (
              <EmptyState title="Checking the website...">This page refreshes automatically.</EmptyState>
            ) : issues.length === 0 ? (
              <EmptyState title="No problems found">This business looks well set up. Probably not a priority lead.</EmptyState>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                <IssueList title="Website" issues={webIssues} />
                <IssueList title="Marketing" issues={mktIssues} empty={hasSite ? "No marketing gaps found." : "Shown once they have a website."} />
              </div>
            )}
            {a?.error && <p className="mt-4 text-sm text-red-600">Audit error: {a.error}</p>}
          </section>

          {/* Speed test */}
          <section className={cardPad}>
            <SectionTitle
              action={
                hasSite && a?.reachability === "ok" && (
                  <form action={speedTestLead}>
                    <input type="hidden" name="id" value={lead.id} />
                    <button className={buttonGhost} disabled={lhBusy}>{lhBusy ? "Testing..." : a?.lighthouse ? "Re-test" : "Run test"}</button>
                  </form>
                )
              }
            >
              Mobile speed test
            </SectionTitle>
            {a?.lighthouse ? (
              <div className="space-y-3">
                <Meter label="Performance" v={a.lighthouse.performance} />
                <Meter label="SEO" v={a.lighthouse.seo} />
                <Meter label="Accessibility" v={a.lighthouse.accessibility} />
                <Meter label="Best practices" v={a.lighthouse.bestPractices} />
                <div className="grid grid-cols-3 gap-2 pt-2 text-center">
                  <Metric label="Largest paint" value={a.lighthouse.lcpMs != null ? `${(a.lighthouse.lcpMs / 1000).toFixed(1)} s` : "–"} />
                  <Metric label="Blocking" value={a.lighthouse.tbtMs != null ? `${a.lighthouse.tbtMs} ms` : "–"} />
                  <Metric label="Layout shift" value={a.lighthouse.cls != null ? a.lighthouse.cls.toFixed(2) : "–"} />
                </div>
                {a.lighthouse_at && <p className="text-xs text-zinc-500">Tested {a.lighthouse_at.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} with Lighthouse (mobile).</p>}
              </div>
            ) : lhBusy ? (
              <EmptyState title={a?.lighthouse_status === "running" ? "Running Lighthouse..." : "Waiting in the queue..."}>About 20 seconds per site.</EmptyState>
            ) : !hasSite ? (
              <EmptyState title="No website to test" />
            ) : a?.reachability !== "ok" ? (
              <EmptyState title="Site not reachable" />
            ) : (
              <EmptyState title="Not tested yet">{a?.lighthouse_error ? `Last attempt failed: ${a.lighthouse_error}` : "Run a Lighthouse test for speed, SEO and accessibility scores."}</EmptyState>
            )}
          </section>
        </div>

        {hasSite && a && a.reachability && (
          <div className="grid gap-6 lg:grid-cols-3">
            <section className={`${cardPad} lg:col-span-2`}>
              <SectionTitle>Website checks</SectionTitle>
              <div className="grid gap-x-8 sm:grid-cols-2">
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  <Check ok={a.reachability === "ok"} label="Website loads" detail={a.http_status ? `HTTP ${a.http_status}${a.response_ms != null ? ` · ${(a.response_ms / 1000).toFixed(1)} s` : ""}` : a.reachability} />
                  <Check ok={a.https} label="Uses HTTPS" />
                  <Check ok={a.ssl_ok} label="Valid SSL certificate" />
                  <Check ok={a.has_viewport} label="Mobile-friendly layout" />
                  <Check ok={a.copyright_year == null ? null : a.copyright_year >= new Date().getFullYear() - 2} label="Recently updated" detail={a.copyright_year ? `© ${a.copyright_year}` : "no year in footer"} />
                  <Check ok={a.legacy_html.length === 0} label="Modern code" detail={a.legacy_html.join(", ") || undefined} />
                </div>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  <Check ok={!!a.title} label="Page title" detail={a.title ?? undefined} />
                  <Check ok={!!a.meta_description} label="Meta description" detail={a.meta_description ?? undefined} />
                  <Check ok={a.h1_count == null ? null : a.h1_count > 0} label="Main heading (H1)" detail={a.h1_count != null ? `${a.h1_count} found` : undefined} />
                  <Check ok={a.has_booking} label="Online booking" />
                  <Check ok={a.has_contact_form} label="Contact form" />
                  <Check ok={a.has_tel_link} label="Tap-to-call link" />
                </div>
              </div>
              {(a.site_emails.length > 0 || a.site_phones.length > 0) && (
                <div className="mt-4 rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-400">
                  Found on the website: {[...a.site_emails, ...a.site_phones].join(" · ")}
                </div>
              )}
            </section>

            <section className={cardPad}>
              <SectionTitle>Tech stack</SectionTitle>
              {techByCat.size === 0 ? (
                <p className="text-sm text-zinc-500">No known tools detected (custom or very basic site).</p>
              ) : (
                <dl className="space-y-3">
                  {[...techByCat.entries()].map(([cat, items]) => (
                    <div key={cat}>
                      <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">{CATEGORY_LABEL[cat] ?? cat}</dt>
                      <dd className="mt-1 flex flex-wrap gap-1.5">
                        {items.map((t) => (
                          <Badge key={t.name} tone="blue">{t.name}{t.version ? ` ${t.version}` : ""}</Badge>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          </div>
        )}

        <section className={cardPad}>
          <SectionTitle>Data sources</SectionTitle>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(lead.source_ids ?? {}).flatMap(([src, ids]) =>
              ids.map((sid) => (
                <span key={sid} className="rounded-lg bg-zinc-100 px-2 py-1 font-mono text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  {src === "osm" ? (
                    <a href={`https://www.openstreetmap.org/${sid}`} target="_blank" rel="noopener noreferrer" className="hover:underline">osm {sid}</a>
                  ) : (
                    `overture ${sid.slice(0, 13)}…`
                  )}
                </span>
              )),
            )}
            {lead.confidence != null && <Badge>confidence {Math.round(lead.confidence * 100)}%</Badge>}
          </div>
          {a?.audited_at && <p className="mt-3 text-xs text-zinc-500">Website checked {a.audited_at.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.</p>}
        </section>
      </main>
    </>
  );
}

function ScoreBlock({ label, score }: { label: string; score: number | null }) {
  const band = scoreBand(score);
  return (
    <div className={`${card} flex w-32 flex-col items-center gap-2 p-4`}>
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</span>
      <ScorePill score={score} size="lg" />
      <span className="text-xs text-zinc-500">{score == null ? "n/a" : `${band.label} lead`}</span>
    </div>
  );
}

function IssueList({ title, issues, empty }: { title: string; issues: Issue[]; empty?: string }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</h3>
      {issues.length === 0 ? (
        <p className="text-sm text-zinc-500">{empty ?? "Nothing found."}</p>
      ) : (
        <ul className="space-y-2">
          {issues.map((i) => (
            <li key={i.code} className="flex items-start gap-3 rounded-xl border border-zinc-100 p-3 dark:border-zinc-800">
              <IssueChip severity={i.severity}>{i.severity}</IssueChip>
              <span className="flex-1 text-sm text-zinc-800 dark:text-zinc-200">{i.label}</span>
              {i.points > 0 && <span className="text-xs tabular-nums text-zinc-400">+{i.points}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Meter({ label, v }: { label: string; v: number }) {
  const pct = Math.round(v * 100);
  const tone = pct >= 90 ? "green" : pct >= 50 ? "amber" : "red";
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">{pct}</span>
      </div>
      <ScoreBar value={pct} tone={tone} />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-zinc-50 p-2 dark:bg-zinc-800/50">
      <div className="text-sm font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-zinc-500">{label}</div>
    </div>
  );
}
