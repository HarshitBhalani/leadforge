"use client";
import { useActionState } from "react";
import { CURRENCIES } from "@/lib/crm";
import { button, input } from "@/components/ui";
import { savePackage, type PackageState } from "../package-actions";

const DELIVERABLES_HINT = [
  "Mobile-friendly 5-page website",
  "WhatsApp and call buttons",
  "Google Business Profile setup",
  "Basic SEO (titles, descriptions)",
  "1 month support",
].join("\n");

export function PackageForm() {
  const [state, action, pending] = useActionState<PackageState, FormData>(savePackage, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-4">
      <label className="text-sm sm:col-span-2">
        <span className="mb-1 block font-medium">Name</span>
        <input name="name" required placeholder="Website Starter" className={input} maxLength={80} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium">Service</span>
        <select name="service" className={input}>
          <option value="website">Website</option>
          <option value="marketing">Marketing</option>
        </select>
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium">Timeline (days)</span>
        <input name="timeline_days" type="number" min={1} max={365} defaultValue={14} className={input} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium">Price</span>
        <input name="price" type="number" min={0} step="0.01" required placeholder="499" className={input} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium">Currency</span>
        <select name="currency" className={input}>
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="text-sm sm:col-span-2">
        <span className="mb-1 block font-medium">Short description</span>
        <input name="description" placeholder="5-page website for local businesses" className={input} maxLength={300} />
      </label>
      <label className="text-sm sm:col-span-4">
        <span className="mb-1 block font-medium">Deliverables (one per line)</span>
        <textarea name="deliverables" rows={5} required className={input} placeholder={DELIVERABLES_HINT} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-4">
        <button className={button} disabled={pending}>
          {pending ? "Saving..." : "Add package"}
        </button>
        {state.ok && <span className="text-sm text-emerald-600">Package added.</span>}
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
      </div>
    </form>
  );
}
