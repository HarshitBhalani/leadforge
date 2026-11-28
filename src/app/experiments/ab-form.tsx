"use client";
import { useActionState } from "react";
import { button, input } from "@/components/ui";
import { createAbTest, type AbState } from "./actions";

export function AbForm() {
  const [state, action, pending] = useActionState<AbState, FormData>(createAbTest, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm sm:col-span-2">
        <span className="mb-1 block text-xs font-medium text-zinc-500">Test name</span>
        <input name="name" required maxLength={80} placeholder="Question vs. statement subject" className={input} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-xs font-medium text-zinc-500">Subject A</span>
        <input name="subject_a" required maxLength={150} placeholder="Website for {name}?" className={input} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-xs font-medium text-zinc-500">Subject B</span>
        <input name="subject_b" required maxLength={150} placeholder="Quick idea for {name}" className={input} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className={button} disabled={pending}>{pending ? "Saving..." : "Create test"}</button>
        <span className="text-xs text-zinc-500">{"{name}"} becomes the business name.</span>
        {state.ok && <span className="text-sm text-emerald-600">Created. Pick it when starting a sequence.</span>}
        {state.error && <span className="text-sm text-red-600">{state.error}</span>}
      </div>
    </form>
  );
}
