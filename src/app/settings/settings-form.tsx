"use client";
import { useActionState } from "react";
import type { Sender } from "@/lib/outreach";
import { button, input } from "@/components/ui";
import { saveSettings, type SettingsState } from "./actions";

const FIELDS: { name: keyof Sender; label: string; hint?: string; placeholder?: string }[] = [
  { name: "sender_name", label: "Your name", placeholder: "Sahil" },
  { name: "sender_title", label: "Job title (shown under your name)", placeholder: "Meta Ads Specialist" },
  { name: "agency_name", label: "Agency / brand name", placeholder: "Pixel Studio" },
  { name: "email", label: "Reply-to email", placeholder: "hello@yourbrand.com" },
  { name: "phone", label: "Phone / WhatsApp", placeholder: "+91 98xxx xxxxx" },
  { name: "website", label: "Your website", placeholder: "https://yourbrand.com" },
  { name: "portfolio_url", label: "Portfolio link", placeholder: "https://yourbrand.com/work" },
  { name: "postal_address", label: "Postal address", hint: "Required in cold emails to the US (CAN-SPAM) and Canada (CASL). Added to the email footer for those countries only." },
];

export function SettingsForm({ initial }: { initial: Sender }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {FIELDS.map((f) => (
        <label key={f.name} className={`text-sm ${f.name === "postal_address" ? "sm:col-span-2" : ""}`}>
          <span className="mb-1 block font-medium text-zinc-700 dark:text-zinc-300">{f.label}</span>
          <input name={f.name} defaultValue={initial[f.name] ?? ""} placeholder={f.placeholder} className={input} maxLength={200} />
          {f.hint && <span className="mt-1 block text-xs text-zinc-500">{f.hint}</span>}
        </label>
      ))}
      <label className="text-sm sm:col-span-2">
        <span className="mb-1 block font-medium text-zinc-700 dark:text-zinc-300">Proof points for Meta emails, one per line — only true claims</span>
        <textarea name="meta_proof" defaultValue={initial.meta_proof ?? ""} rows={3} maxLength={500} placeholder={"Managed Meta ads for 5 D2C brands\nCut cost per purchase by 30% for a jewellery store"} className={input} />
        <span className="mt-1 block text-xs text-zinc-500">Up to two lines are added to Meta Ads emails. Leave empty to make no claims.</span>
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className={button} disabled={pending}>{pending ? "Saving..." : "Save"}</button>
        {state.ok && <span className="text-sm text-emerald-600">Saved. New drafts use these details.</span>}
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
      </div>
    </form>
  );
}
