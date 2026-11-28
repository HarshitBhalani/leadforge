"use client";
import { useActionState, useState } from "react";
import { createSearch, type SearchFormState } from "./actions";
import { button, input } from "@/components/ui";

export function NewSearchForm({ niches }: { niches: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<SearchFormState, FormData>(createSearch, {});
  const [niche, setNiche] = useState(niches[0]?.key ?? "custom");

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="text-sm">
        <span className="mb-1 block text-zinc-500">Niche</span>
        <select name="niche" className={input} value={niche} onChange={(e) => setNiche(e.target.value)}>
          {niches.map((n) => (
            <option key={n.key} value={n.key}>
              {n.label}
            </option>
          ))}
          <option value="custom">Custom keyword...</option>
        </select>
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-zinc-500">City</span>
        <input name="location" className={input} placeholder="Austin, Texas, USA" required maxLength={120} />
      </label>
      <button className={button} disabled={pending}>
        {pending ? "Starting..." : "Find businesses"}
      </button>
      {niche === "custom" && (
        <label className="text-sm sm:col-span-3">
          <span className="mb-1 block text-zinc-500">Custom keyword (matches business name and category)</span>
          <input name="customKeyword" className={input} placeholder="pool cleaning" required maxLength={40} />
        </label>
      )}
      {state.error && <p className="text-sm text-red-600 sm:col-span-3">{state.error}</p>}
    </form>
  );
}
