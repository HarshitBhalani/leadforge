"use client";
import { useMemo, useState } from "react";
import type { Drafts } from "@/lib/outreach";
import type { EmailRule, Lang } from "@/lib/countries";
import { buttonGhost } from "./ui";
import { markContacted } from "@/app/leads/crm-actions";

type Channel = "email" | "whatsapp" | "instagram" | "call" | "followup1" | "followup2";
type AiMsg = { channel: string; lang: string; subject: string | null; body: string };

const CHANNEL_LABEL: Record<Channel, string> = {
  email: "Email", whatsapp: "WhatsApp", instagram: "Instagram DM", call: "Call script", followup1: "Follow-up 1", followup2: "Follow-up 2",
};
const LANG_LABEL: Record<Lang, string> = { en: "English", ar: "العربية", de: "Deutsch" };

export function OutreachPanel({
  drafts, ai, langs, email, whatsapp, emailRule, channelsOrder, leadId, blocked,
}: {
  leadId: string;
  blocked: boolean;
  drafts: Partial<Record<Lang, Drafts>>;
  ai: AiMsg[];
  langs: Lang[];
  email: string | null;
  whatsapp: string | null; // E.164
  emailRule: EmailRule;
  channelsOrder: Channel[];
}) {
  const [lang, setLang] = useState<Lang>(langs[0] ?? "en");
  const d = drafts[lang] ?? drafts.en!;
  const available = channelsOrder.filter((c) => (c === "call" ? !!d.call : true));
  const [channel, setChannel] = useState<Channel>(available[0] ?? "email");
  const [useAi, setUseAi] = useState(true);
  const aiFor = (ch: string) => ai.find((m) => m.lang === lang && m.channel === ch);

  const base = useMemo(() => {
    const aiMsg = useAi ? aiFor(channel === "instagram" ? "whatsapp" : channel) : undefined;
    if (channel === "email") return { subject: aiMsg?.subject ?? d.email.subject, body: aiMsg?.body ?? d.email.body };
    const text = channel === "call" ? d.call ?? "" : (d[channel] as string);
    return { subject: null, body: aiMsg?.body ?? text };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, lang, useAi, d, ai]);

  const key = `${lang}|${channel}|${useAi}`;
  const [edits, setEdits] = useState<Record<string, { subject: string | null; body: string }>>({});
  const cur = edits[key] ?? base;
  const [copied, setCopied] = useState<string | null>(null);
  const hasAi = ai.some((m) => m.lang === lang);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied("Copy failed");
    }
  }

  const waHref = !blocked && whatsapp ? `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(cur.body)}` : null;
  const mailHref = !blocked && email && emailRule !== "no" ? `mailto:${email}?subject=${encodeURIComponent(cur.subject ?? "")}&body=${encodeURIComponent(cur.body)}` : null;
  const rtl = lang === "ar";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
          {available.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setChannel(c)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${channel === c ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"}`}
            >
              {CHANNEL_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {langs.length > 1 &&
            langs.map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${lang === l ? "bg-blue-600 text-white ring-blue-600" : "text-zinc-600 ring-zinc-300 dark:text-zinc-300 dark:ring-zinc-700"}`}>
                {LANG_LABEL[l]}
              </button>
            ))}
          {hasAi && (
            <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="size-3.5 accent-blue-600" /> AI version
            </label>
          )}
        </div>
      </div>

      {channel === "email" && emailRule !== "ok" && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-xs ${emailRule === "no" ? "bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300" : "bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200"}`}>
          {emailRule === "no"
            ? "Cold email is not allowed in this country. Use this text for LinkedIn or a contact-form request instead."
            : "Cold email is restricted here: only email addresses the business published, about their business, with your address and an opt-out."}
        </p>
      )}

      <div className="mt-3 space-y-2">
        {cur.subject != null && (
          <input
            dir={rtl ? "rtl" : "ltr"}
            value={cur.subject}
            onChange={(e) => setEdits({ ...edits, [key]: { ...cur, subject: e.target.value } })}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-950"
            aria-label="Subject"
          />
        )}
        <textarea
          dir={rtl ? "rtl" : "ltr"}
          value={cur.body}
          onChange={(e) => setEdits({ ...edits, [key]: { ...cur, body: e.target.value } })}
          rows={channel === "email" || channel === "call" || channel.startsWith("followup") ? 14 : 6}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-sans text-sm leading-relaxed dark:border-zinc-700 dark:bg-zinc-950"
          aria-label="Message"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={buttonGhost} onClick={() => copy(cur.subject ? `${cur.subject}\n\n${cur.body}` : cur.body, "Copied")}>
          Copy{cur.subject ? " all" : ""}
        </button>
        {cur.subject != null && <button type="button" className={buttonGhost} onClick={() => copy(cur.body, "Body copied")}>Copy body</button>}
        {(channel === "whatsapp" || channel === "followup1" || channel === "followup2") && waHref && (
          <a href={waHref} onClick={() => void markContacted(leadId, "whatsapp")} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">
            Open in WhatsApp
          </a>
        )}
        {channel === "email" && mailHref && (
          <a href={mailHref} onClick={() => void markContacted(leadId, "email")} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
            Open in email app
          </a>
        )}
        {(channel === "instagram" || channel === "call") && (
          <button type="button" className={buttonGhost} onClick={() => { void markContacted(leadId, channel); setCopied("Logged as contacted"); }}>
            Mark as {channel === "call" ? "called" : "sent"}
          </button>
        )}
        {copied && <span className="text-xs text-emerald-600">{copied}</span>}
        <span className="ms-auto text-xs text-zinc-500">Read it once before sending. Edits stay until you reload.</span>
      </div>
    </div>
  );
}
