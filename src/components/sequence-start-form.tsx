"use client";
import { useActionState, useState } from "react";
import type { Lang } from "@/lib/countries";
import { startSequence, type StartState } from "@/app/leads/email-actions";
import { button, input } from "./ui";

type Draft = { subject: string; body: string; followup1: string; followup2: string };
const LANG_LABEL: Record<Lang, string> = { en: "English", ar: "العربية", de: "Deutsch" };

export function SequenceStartForm({
  leadId, emails, drafts, langs, needsPublishedConfirm, countryName, abTests,
}: {
  abTests: { id: number; name: string }[];
  leadId: string;
  emails: string[];
  drafts: Partial<Record<Lang, Draft>>;
  langs: Lang[];
  needsPublishedConfirm: boolean;
  countryName: string;
}) {
  const [state, action, pending] = useActionState<StartState, FormData>(startSequence, {});
  const [lang, setLang] = useState<Lang>(langs[0] ?? "en");
  const d = drafts[lang] ?? drafts.en!;
  const rtl = lang === "ar";

  if (state.ok) return <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">Sequence started. The first email goes out during their business hours.</p>;

  return (
    <form action={action} key={lang} className="space-y-3">
      <input type="hidden" name="id" value={leadId} />
      <input type="hidden" name="lang" value={lang} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1 text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">Send to</span>
          <select name="to_email" className={input}>
            {emails.map((e) => <option key={e}>{e}</option>)}
          </select>
        </label>
        {langs.length > 1 && (
          <div className="flex gap-1">
            {langs.map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${lang === l ? "bg-blue-600 text-white ring-blue-600" : "text-zinc-600 ring-zinc-300 dark:text-zinc-300 dark:ring-zinc-700"}`}>
                {LANG_LABEL[l]}
              </button>
            ))}
          </div>
        )}
      </div>
      {abTests.length > 0 && (
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-500">Subject line</span>
          <select name="ab_test_id" className={input} defaultValue="">
            <option value="">Use the subject below</option>
            {abTests.map((t) => <option key={t.id} value={t.id}>A/B test: {t.name} (random A or B)</option>)}
          </select>
        </label>
      )}
      <fieldset className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
        <legend className="px-1 text-xs font-medium text-zinc-500">Email 1 · now (their business hours)</legend>
        <input name="s1_subject" defaultValue={d.subject} dir={rtl ? "rtl" : "ltr"} className={`${input} font-medium`} required maxLength={200} />
        <textarea name="s1_body" defaultValue={d.body} dir={rtl ? "rtl" : "ltr"} rows={9} className={input} required maxLength={5000} />
      </fieldset>
      <fieldset className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
        <legend className="px-1 text-xs font-medium text-zinc-500">Email 2 · +3 days, same thread (leave empty to skip)</legend>
        <textarea name="s2_body" defaultValue={d.followup1} dir={rtl ? "rtl" : "ltr"} rows={4} className={input} maxLength={3000} />
      </fieldset>
      <fieldset className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
        <legend className="px-1 text-xs font-medium text-zinc-500">Email 3 · +7 days, same thread (leave empty to skip)</legend>
        <textarea name="s3_body" defaultValue={d.followup2} dir={rtl ? "rtl" : "ltr"} rows={4} className={input} maxLength={3000} />
      </fieldset>
      {needsPublishedConfirm && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="published" value="1" className="mt-1 size-4 accent-blue-600" required />
          <span>The business published this address itself (website or listing). Required for cold email in {countryName}.</span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} disabled={pending}>{pending ? "Starting..." : "Start sequence"}</button>
        <span className="text-xs text-zinc-500">Stops automatically when they reply, bounce or unsubscribe.</span>
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
